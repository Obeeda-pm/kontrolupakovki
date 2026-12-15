-- Память отдела по имени листа подбора («Значки закат П.xlsx» -> «Полиграфия»).
-- Заполняется при переносе поставки; используется при загрузке для товаров, которым не нашёлся отдел.
CREATE TABLE IF NOT EXISTS supply_name_departments (
 name_key TEXT PRIMARY KEY NOT NULL,
 department TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 updated_by INTEGER
);
