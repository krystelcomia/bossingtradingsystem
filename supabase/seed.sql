-- ============================================================================
-- Seed Data (100% Fictional Business Data for Testing & Initial Setup)
-- ============================================================================

INSERT INTO public.categories (code, name, description) VALUES
  ('CAT-ENG', 'Engine & Drivetrain', 'Filters, belts, gaskets, injectors, and engine overhaul kits'),
  ('CAT-HYD', 'Hydraulic Components', 'Hydraulic hoses, seals, cylinders, pumps, and control valves'),
  ('CAT-LUB', 'Lubricants & Fluids', 'Engine oil, hydraulic fluid, gear oil, grease, and coolant'),
  ('CAT-TIR', 'Tires & Undercarriage', 'Heavy-duty truck tires, track shoes, rollers, and sprockets'),
  ('CAT-ELC', 'Electrical & Lighting', 'Batteries, alternators, starters, sensors, and work lamps'),
  ('CAT-BRK', 'Brakes & Suspension', 'Brake pads, air chambers, leaf springs, and shock absorbers'),
  ('CAT-GEN', 'Consumables & Hardware', 'Bolts, nuts, welding rods, shop rags, and safety gear')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.suppliers (code, name, contact_person, phone, email, address, tin) VALUES
  ('SUP-001', 'Northline Industrial Parts Corp.', 'Marco Villanueva', '+63 917 555 0101', 'sales@northline-industrial.example', '142 North Industrial Ave, Metro Industrial Park', '104-882-910-000'),
  ('SUP-002', 'Summit Heavy Hydraulics Inc.', 'Elena Reyes', '+63 917 555 0102', 'orders@summithydraulics.example', '88 Hydraulic Way, Harbor District', '209-441-320-000'),
  ('SUP-003', 'Pacific Petro & Lubes Co.', 'David Tan', '+63 917 555 0103', 'supply@pacificpetro.example', '55 Refinery Rd, South Port Zone', '315-772-190-000'),
  ('SUP-004', 'Titan Tire & Undercarriage Supply', 'Ramon Cruz', '+63 917 555 0104', 'dispatch@titantire.example', '210 Logistics Blvd, East Depot', '418-229-650-000')
ON CONFLICT (code) DO NOTHING;

-- Fictional Inventory Items
INSERT INTO public.inventory_items (item_code, name, category_id, description, unit, min_stock_level, preferred_supplier_id, quantity_on_hand, unit_cost, location)
SELECT 'PRT-1001', 'Heavy Duty Oil Filter LF9009', c.id, 'Spin-on dual-flow engine oil filter for diesel trucks', 'pcs', 10, s.id, 24, 1450.00, 'Rack A-01'
FROM public.categories c, public.suppliers s WHERE c.code = 'CAT-ENG' AND s.code = 'SUP-001'
ON CONFLICT (item_code) DO NOTHING;

INSERT INTO public.inventory_items (item_code, name, category_id, description, unit, min_stock_level, preferred_supplier_id, quantity_on_hand, unit_cost, location)
SELECT 'PRT-1002', 'Primary Air Filter Element AF255', c.id, 'Radial seal air filter element for excavators', 'pcs', 8, s.id, 6, 2850.00, 'Rack A-02'
FROM public.categories c, public.suppliers s WHERE c.code = 'CAT-ENG' AND s.code = 'SUP-001'
ON CONFLICT (item_code) DO NOTHING;

INSERT INTO public.inventory_items (item_code, name, category_id, description, unit, min_stock_level, preferred_supplier_id, quantity_on_hand, unit_cost, location)
SELECT 'PRT-2001', 'High-Pressure Hydraulic Hose 3/4"', c.id, '4-wire spiral hydraulic hose assembly (2m)', 'pcs', 6, s.id, 14, 3200.00, 'Rack B-01'
FROM public.categories c, public.suppliers s WHERE c.code = 'CAT-HYD' AND s.code = 'SUP-002'
ON CONFLICT (item_code) DO NOTHING;

INSERT INTO public.inventory_items (item_code, name, category_id, description, unit, min_stock_level, preferred_supplier_id, quantity_on_hand, unit_cost, location)
SELECT 'PRT-2002', 'Boom Cylinder Seal Kit', c.id, 'Complete Viton seal kit for 20-ton excavator boom cylinder', 'sets', 4, s.id, 0, 6400.00, 'Rack B-03'
FROM public.categories c, public.suppliers s WHERE c.code = 'CAT-HYD' AND s.code = 'SUP-002'
ON CONFLICT (item_code) DO NOTHING;

INSERT INTO public.inventory_items (item_code, name, category_id, description, unit, min_stock_level, preferred_supplier_id, quantity_on_hand, unit_cost, location)
SELECT 'PRT-3001', '15W-40 Diesel Engine Oil (20L Pail)', c.id, 'API CK-4 heavy duty diesel engine oil', 'pails', 12, s.id, 18, 4950.00, 'Bay C-01'
FROM public.categories c, public.suppliers s WHERE c.code = 'CAT-LUB' AND s.code = 'SUP-003'
ON CONFLICT (item_code) DO NOTHING;

INSERT INTO public.inventory_items (item_code, name, category_id, description, unit, min_stock_level, preferred_supplier_id, quantity_on_hand, unit_cost, location)
SELECT 'PRT-3002', 'ISO VG 68 Hydraulic Fluid (200L Drum)', c.id, 'Anti-wear hydraulic oil for heavy machinery', 'drums', 3, s.id, 2, 24500.00, 'Bay C-04'
FROM public.categories c, public.suppliers s WHERE c.code = 'CAT-LUB' AND s.code = 'SUP-003'
ON CONFLICT (item_code) DO NOTHING;

INSERT INTO public.inventory_items (item_code, name, category_id, description, unit, min_stock_level, preferred_supplier_id, quantity_on_hand, unit_cost, location)
SELECT 'PRT-4001', '11R22.5 Drive Axle Truck Tire', c.id, 'All-steel radial lug tire for 10-wheeler dump truck', 'pcs', 6, s.id, 10, 14800.00, 'Yard D-01'
FROM public.categories c, public.suppliers s WHERE c.code = 'CAT-TIR' AND s.code = 'SUP-004'
ON CONFLICT (item_code) DO NOTHING;

INSERT INTO public.inventory_items (item_code, name, category_id, description, unit, min_stock_level, preferred_supplier_id, quantity_on_hand, unit_cost, location)
SELECT 'PRT-5001', '24V Heavy Duty Starter Battery N150', c.id, 'Maintenance-free commercial battery 150Ah', 'pcs', 4, s.id, 7, 9200.00, 'Rack E-02'
FROM public.categories c, public.suppliers s WHERE c.code = 'CAT-ELC' AND s.code = 'SUP-001'
ON CONFLICT (item_code) DO NOTHING;

-- Fictional Company Vehicles (Trucks)
INSERT INTO public.vehicles (asset_code, name, vehicle_type, brand, model, plate_number, serial_number, description, acquisition_date, status) VALUES
  ('TRK-001', 'Dump Truck Unit 01', '10-Wheeler Dump Truck', 'Isuzu', 'Giga CYZ52', 'NAA-4101', 'ISZ-CYZ-99012', '18 cu.m. hauling dump truck for aggregate delivery', '2023-03-15', 'Available'),
  ('TRK-002', 'Dump Truck Unit 02', '10-Wheeler Dump Truck', 'Hino', '700 Series Profia', 'NAA-4102', 'HNO-700-88211', '18 cu.m. dump truck assigned to quarry haulage', '2023-06-20', 'Available'),
  ('TRK-003', 'Lowbed Hauler 01', 'Prime Mover + Lowbed', 'Volvo', 'FH16 540', 'NAB-8820', 'VLV-FH16-44120', '45-ton heavy equipment transport lowbed trailer', '2022-11-05', 'Under Maintenance'),
  ('TRK-004', 'Service Utility Pickup 01', '4x4 Service Truck', 'Toyota', 'Hilux Fleet', 'NAC-1904', 'TYT-HLX-77319', 'Mobile field mechanic & parts delivery pickup', '2024-01-12', 'Available')
ON CONFLICT (asset_code) DO NOTHING;

-- Fictional Heavy Equipment (For Rental)
INSERT INTO public.equipment (asset_code, name, equipment_type, brand, model, serial_number, description, acquisition_date, daily_rate, status) VALUES
  ('EQP-001', 'Hydraulic Excavator 20T #1', 'Crawler Excavator', 'Caterpillar', '320D2', 'CAT320D-00192', '20-ton crawler excavator with 1.0 cu.m. rock bucket', '2022-05-10', 18500.00, 'Available'),
  ('EQP-002', 'Hydraulic Excavator 20T #2', 'Crawler Excavator', 'Komatsu', 'PC200-8M0', 'KMT200-55810', '20-ton excavator with breaker line', '2023-02-18', 18000.00, 'Rented'),
  ('EQP-003', 'Wheel Loader 3.0m3', 'Wheel Loader', 'SDLG', 'LG956L', 'SDLG-956-33102', '5-ton payload front wheel loader', '2023-09-01', 15000.00, 'Available'),
  ('EQP-004', 'Vibratory Road Roller 12T', 'Single Drum Compactor', 'Bomag', 'BW211D-4', 'BMG-211-11094', '12-ton smooth drum vibratory soil compactor', '2021-08-22', 12500.00, 'Under Maintenance')
ON CONFLICT (asset_code) DO NOTHING;
