-- Este grupo venía usando "SUDAMERIS" como banco_id desde antes de que el
-- BCP impusiera el formato BCO1/BCO2/BCO3/BCO4 (doc 01, sección 3). El
-- BCP nos asignó "BCO3", así que renombramos acá el valor ya persistido
-- en cuentas.banco_id para las cuentas propias (el resto del código ya
-- toma el id nuevo desde la config -- ver BANCO_ID en .env/docker-compose).
--
-- No se toca el tipo de columna (ya era TEXT, sin CHECK de formato), solo
-- los valores existentes. También hay que renombrar banco_origen /
-- banco_destino en "operaciones" (0002_create_operaciones), que guardan el
-- mismo valor de banco_id para cada lado de una operación.
UPDATE cuentas SET banco_id = 'BCO3' WHERE banco_id = 'SUDAMERIS';
UPDATE operaciones SET banco_origen = 'BCO3' WHERE banco_origen = 'SUDAMERIS';
UPDATE operaciones SET banco_destino = 'BCO3' WHERE banco_destino = 'SUDAMERIS';
