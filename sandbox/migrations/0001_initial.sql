CREATE TABLE `cliente` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`nombre` text NOT NULL,
	`nit` text NOT NULL UNIQUE
);
CREATE TABLE `proyecto` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`nombre` text NOT NULL,
	`cliente_id` integer NOT NULL,
	CONSTRAINT `fk_proyecto_cliente_id_cliente_id_fk` FOREIGN KEY (`cliente_id`) REFERENCES `cliente`(`id`)
);
CREATE TABLE `factura` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`numero` text NOT NULL UNIQUE,
	`total` integer NOT NULL,
	`estado` text DEFAULT 'borrador' NOT NULL,
	`creada` integer NOT NULL,
	`cliente_id` integer NOT NULL,
	`proyecto_id` integer,
	CONSTRAINT `fk_factura_cliente_id_cliente_id_fk` FOREIGN KEY (`cliente_id`) REFERENCES `cliente`(`id`),
	CONSTRAINT `fk_factura_proyecto_id_proyecto_id_fk` FOREIGN KEY (`proyecto_id`) REFERENCES `proyecto`(`id`)
);
CREATE INDEX `proyecto_cliente_id_idx` ON `proyecto` (`cliente_id`);
CREATE INDEX `factura_cliente_id_idx` ON `factura` (`cliente_id`);
CREATE INDEX `factura_proyecto_id_idx` ON `factura` (`proyecto_id`);
