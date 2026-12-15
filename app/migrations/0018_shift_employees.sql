-- Keep the printed names in operator, including the original text of old shifts.
ALTER TABLE shifts ADD COLUMN employee_ids TEXT NOT NULL DEFAULT '[]';
