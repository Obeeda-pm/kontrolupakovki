-- Keep legacy rows intact. These guards also work if an old database already has conflicts.
ALTER TABLE shifts ADD COLUMN correction INTEGER NOT NULL DEFAULT 0;
ALTER TABLE shifts ADD COLUMN bonus_cents INTEGER;
UPDATE shifts SET bonus_cents=COALESCE((SELECT CAST(ROUND(CAST(value AS REAL)*100) AS INTEGER) FROM app_settings WHERE key='bonus_rate_per_item'),0) WHERE status='closed';
ALTER TABLE scans ADD COLUMN operation_key TEXT;
ALTER TABLE scans ADD COLUMN undone_by INTEGER;
ALTER TABLE scans ADD COLUMN undone_at TEXT;
CREATE UNIQUE INDEX idx_scan_operation ON scans(operation_key) WHERE operation_key IS NOT NULL;
CREATE INDEX idx_open_shifts ON shifts(status,id);
CREATE INDEX idx_scans_item_status ON scans(item_id,status);
CREATE INDEX idx_scans_shift_shipment ON scans(shift_id,shipment,status);
CREATE TRIGGER one_open_insert BEFORE INSERT ON shifts
WHEN NEW.status='open' AND EXISTS (SELECT 1 FROM shifts WHERE status='open')
BEGIN
 SELECT RAISE(ABORT,'kontur_shift_open');
END;
CREATE TRIGGER one_open_update BEFORE UPDATE OF status ON shifts
WHEN NEW.status='open' AND EXISTS (SELECT 1 FROM shifts WHERE status='open' AND id<>NEW.id)
BEGIN
 SELECT RAISE(ABORT,'kontur_shift_open');
END;
CREATE TRIGGER lock_rate AFTER UPDATE OF status ON shifts
WHEN NEW.status='closed' AND NEW.bonus_cents IS NULL
BEGIN
 UPDATE shifts SET correction=0, bonus_cents=COALESCE((SELECT CAST(ROUND(CAST(value AS REAL)*100) AS INTEGER) FROM app_settings WHERE key='bonus_rate_per_item'),0) WHERE id=NEW.id;
END;
CREATE TRIGGER guard_item_insert BEFORE INSERT ON items
BEGIN
 SELECT RAISE(ABORT,'kontur_shift_closed') WHERE NOT EXISTS(SELECT 1 FROM shifts WHERE id=NEW.shift_id AND status='open');
 SELECT RAISE(ABORT,'kontur_duplicate') WHERE EXISTS(SELECT 1 FROM items WHERE shift_id=NEW.shift_id AND shipment=NEW.shipment);
END;
CREATE TRIGGER guard_item_update BEFORE UPDATE OF shipment,shift_id,expected ON items
BEGIN
 SELECT RAISE(ABORT,'kontur_shift_closed') WHERE NOT EXISTS(SELECT 1 FROM shifts WHERE id=NEW.shift_id AND status='open');
 SELECT RAISE(ABORT,'kontur_duplicate') WHERE EXISTS(SELECT 1 FROM items WHERE shift_id=NEW.shift_id AND shipment=NEW.shipment AND id<>NEW.id);
 SELECT RAISE(ABORT,'kontur_already_packed') WHERE (NEW.shipment<>OLD.shipment AND OLD.packed>0) OR NEW.expected<OLD.packed+(SELECT COUNT(*) FROM debt_settlements WHERE item_id=OLD.id);
END;
CREATE TRIGGER guard_item_delete BEFORE DELETE ON items
BEGIN
 SELECT RAISE(ABORT,'kontur_already_packed') WHERE OLD.packed>0 OR EXISTS(SELECT 1 FROM debt_settlements WHERE item_id=OLD.id);
 SELECT RAISE(ABORT,'kontur_shift_closed') WHERE NOT EXISTS(SELECT 1 FROM shifts WHERE id=OLD.shift_id AND status='open');
END;
-- The trigger and its parent write commit together, including on an exception.
CREATE TRIGGER apply_scan AFTER INSERT ON scans WHEN NEW.status='packed'
BEGIN
 UPDATE items SET packed=packed+1 WHERE id=NEW.item_id AND shift_id=NEW.shift_id
    AND packed+(SELECT COUNT(*) FROM debt_settlements WHERE item_id=NEW.item_id)<expected;
 SELECT RAISE(ABORT,'kontur_counter') WHERE changes()<>1;
END;
CREATE TRIGGER apply_debt AFTER INSERT ON scans WHEN NEW.status='packed_debt'
BEGIN
 INSERT INTO debt_settlements(item_id,scan_id,shift_id,created_at)
 SELECT i.id,NEW.id,NEW.shift_id,NEW.created_at FROM items i JOIN shifts sh ON sh.id=i.shift_id
 WHERE i.id=NEW.item_id AND sh.status='closed' AND i.debt_removed_at IS NULL
 AND i.expected-i.packed>(SELECT COUNT(*) FROM debt_settlements WHERE item_id=i.id);
 SELECT RAISE(ABORT,'kontur_counter') WHERE changes()<>1;
END;
CREATE TRIGGER reverse_scan AFTER UPDATE OF status ON scans
WHEN NEW.status='undone' AND OLD.status IN ('packed','packed_debt')
BEGIN
 UPDATE items SET packed=packed-1 WHERE id=OLD.item_id AND OLD.status='packed' AND packed>0;
 SELECT RAISE(ABORT,'kontur_counter') WHERE OLD.status='packed' AND changes()<>1;
 DELETE FROM debt_settlements WHERE scan_id=OLD.id;
END;
