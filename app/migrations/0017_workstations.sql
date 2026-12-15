-- Workstations poll this single counter instead of downloading every item when idle.
CREATE TABLE packing_revision(id INTEGER PRIMARY KEY, revision INTEGER NOT NULL);
INSERT INTO packing_revision VALUES (1,1);
CREATE TRIGGER revision_shifts_insert AFTER INSERT ON shifts
BEGIN
 UPDATE packing_revision SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER revision_shifts_update AFTER UPDATE ON shifts
BEGIN
 UPDATE packing_revision SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER revision_imports_insert AFTER INSERT ON imports
BEGIN
 UPDATE packing_revision SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER revision_imports_update AFTER UPDATE ON imports
BEGIN
 UPDATE packing_revision SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER revision_imports_delete AFTER DELETE ON imports
BEGIN
 UPDATE packing_revision SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER revision_items_update AFTER UPDATE OF department,shipment,supply,name,sku,expected,barcode,debt_removed_at ON items
BEGIN
 UPDATE packing_revision SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER revision_scans_insert AFTER INSERT ON scans
BEGIN
 UPDATE packing_revision SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER revision_scans_update AFTER UPDATE OF status ON scans
BEGIN
 UPDATE packing_revision SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER revision_users_update AFTER UPDATE OF full_name ON users
BEGIN
 UPDATE packing_revision SET revision=revision+1 WHERE id=1;
END;
