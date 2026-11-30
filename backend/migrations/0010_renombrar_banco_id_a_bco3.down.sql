UPDATE cuentas SET banco_id = 'SUDAMERIS' WHERE banco_id = 'BCO3';
UPDATE operaciones SET banco_origen = 'SUDAMERIS' WHERE banco_origen = 'BCO3';
UPDATE operaciones SET banco_destino = 'SUDAMERIS' WHERE banco_destino = 'BCO3';
