-- ============================================================================
-- BossTradingSystem: FICTIONAL DEMO / SAMPLE DATA SEED
-- Aligned with the Excel workbook structure (Categories, Vehicle List,
-- Parts List, Inventory, P.O., Parts In, Parts Out, Monthly Inventory).
--
-- IMPORTANT:
-- - 100% fictional demonstration records clearly tagged with DEMO- / [DEMO].
-- - Does NOT overwrite or delete existing records (uses ON CONFLICT DO NOTHING).
-- - To remove all demo records before production go-live, delete rows where
--   code/asset_code/po_number/reference_no/item_code LIKE 'DEMO-%' or 'PRT-%'
--   (tagged with '[DEMO]' in description/remarks/notes).
-- ============================================================================

-- 1. CATEGORIES (Excel Categories sheet structure)
INSERT INTO public.categories (code, name, description) VALUES
  ('DEMO-CAT-01', 'Lights [DEMO]', 'Sample Category: Head Light, Tail Light, Brake Light, Front Blinker, Rear Blinker'),
  ('DEMO-CAT-02', 'Electrical [DEMO]', 'Sample Category: Battery, Spark Plug, Jumper Cables, Fuses'),
  ('DEMO-CAT-03', 'Filters [DEMO]', 'Sample Category: Cabin Air Filter, Engine Air Filter, Oil Filter, Fuel Filter'),
  ('DEMO-CAT-04', 'Fluids [DEMO]', 'Sample Category: Engine Oil, Radiator Fluid, Transmission Fluid, Brake Fluid, Coolant'),
  ('DEMO-CAT-05', 'Brakes & Tires [DEMO]', 'Sample Category: Brake Pad, Brake Rotor, Tire, Wheel'),
  ('DEMO-CAT-06', 'Windshield Wipers [DEMO]', 'Sample Category: Front Right, Front Left, Rear Wiper Blades'),
  ('DEMO-CAT-07', 'Misc [DEMO]', 'Sample Category: First Aid Kit, Hi-vis Vest, Hardware & Fasteners')
ON CONFLICT (code) DO NOTHING;

-- 2. SUPPLIERS (Fictional Vendors)
INSERT INTO public.suppliers (code, name, contact_person, phone, email, address, notes) VALUES
  ('DEMO-SUP-01', '[DEMO] Apex Heavy Parts Supply', 'Ramon Santos', '0917-555-0101', 'sales@apexdemo.example', 'Sample Industrial Park, Bldg 1', 'SAMPLE DATA - Heavy equipment & hydraulic parts'),
  ('DEMO-SUP-02', '[DEMO] Metro Diesel & Filters Corp.', 'Elena Reyes', '0917-555-0102', 'orders@metrodieseldemo.example', 'Sample Commerce Ave, Unit 4', 'SAMPLE DATA - Filters & engine components'),
  ('DEMO-SUP-03', '[DEMO] Ironclad Tire & Brake Depot', 'Carlos Mendoza', '0917-555-0103', 'support@ironcladdemo.example', 'Sample Highway Km 18', 'SAMPLE DATA - Tires, rims, and brake assemblies'),
  ('DEMO-SUP-04', '[DEMO] Summit Industrial Lubricants', 'Teresa Lim', '0917-555-0104', 'lubricants@summitdemo.example', 'Sample Port Area, Warehouse 7', 'SAMPLE DATA - Oils, coolants, and hydraulic fluids'),
  ('DEMO-SUP-05', '[DEMO] Alpha Bolt & Electrical Trading', 'Marco Cruz', '0917-555-0105', 'info@alphaboltdemo.example', 'Sample Hardware Row, Stall 12', 'SAMPLE DATA - Electrical, lighting, and fasteners')
ON CONFLICT (code) DO NOTHING;

-- 3. VEHICLES & HEAVY EQUIPMENT (Excel Vehicle List sheet structure)
INSERT INTO public.vehicles (asset_code, name, vehicle_type, brand, model, plate_number, serial_number, description, acquisition_date, status) VALUES
  ('DEMO-TRK-01', '[DEMO] Transit Mixer 01', 'Mixer', 'Foton', 'BJ5253', 'DEM-1001', 'CHS-DEMO-1001', '[DEMO] Company: Demo Fleet A | Driver: Juan Dela Cruz | Year: 2022', '2022-03-15', 'Available'),
  ('DEMO-TRK-02', '[DEMO] Transit Mixer 02', 'Mixer', 'Sinotruk', 'HOWO 6x4', 'DEM-1002', 'CHS-DEMO-1002', '[DEMO] Company: Demo Fleet A | Driver: Pedro Bautista | Year: 2023', '2023-01-20', 'Available'),
  ('DEMO-TRK-03', '[DEMO] Dump Truck 10-Wheeler', 'Trucks', 'Isuzu', 'Giga CYZ', 'DEM-1003', 'CHS-DEMO-1003', '[DEMO] Company: Demo Fleet B | Driver: Noel Garcia | Year: 2021', '2021-08-10', 'Under Maintenance'),
  ('DEMO-TRK-04', '[DEMO] Service Pickup 01', 'Service Vehicle', 'Toyota', 'Hilux 4x4', 'DEM-1004', 'CHS-DEMO-1004', '[DEMO] Company: Demo Fleet A | Driver: Mark Villanueva | Year: 2024', '2024-02-05', 'Available')
ON CONFLICT (asset_code) DO NOTHING;

INSERT INTO public.equipment (asset_code, name, equipment_type, brand, model, serial_number, description, acquisition_date, daily_rate, status) VALUES
  ('DEMO-EQP-01', '[DEMO] Hydraulic Excavator 20T', 'Equipment', 'Komatsu', 'PC200-8', 'SER-DEMO-2001', '[DEMO] Company: Demo Rentals | Operator: Mario Torres | Year: 2022', '2022-05-12', 18500.00, 'Rented'),
  ('DEMO-EQP-02', '[DEMO] Wheel Loader 3.0m3', 'Equipment', 'SDLG', 'LG956L', 'SER-DEMO-2002', '[DEMO] Company: Demo Rentals | Operator: Rico Navarro | Year: 2023', '2023-04-18', 15000.00, 'Available'),
  ('DEMO-EQP-03', '[DEMO] Vibratory Road Roller', 'Machine', 'Bomag', 'BW211D', 'SER-DEMO-2003', '[DEMO] Company: Demo Rentals | Operator: Allan Castro | Year: 2021', '2021-11-03', 12000.00, 'Under Maintenance'),
  ('DEMO-EQP-04', '[DEMO] Motor Grader 140HP', 'Equipment', 'Lonking', 'CDM1165', 'SER-DEMO-2004', '[DEMO] Company: Demo Rentals | Operator: Dante Ramos | Year: 2023', '2023-09-22', 16500.00, 'Available')
ON CONFLICT (asset_code) DO NOTHING;
