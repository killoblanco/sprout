CREATE TABLE `post` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`title` text NOT NULL,
	`slug` text NOT NULL UNIQUE,
	`summary` text,
	`body` text NOT NULL,
	`cover` text,
	`cover_alt` text,
	`category_id` integer,
	`published_at` integer,
	`updated_at` integer NOT NULL,
	`author_id` integer NOT NULL,
	CONSTRAINT `fk_post_category_id_blog_category_id_fk` FOREIGN KEY (`category_id`) REFERENCES `blog_category`(`id`),
	CONSTRAINT `fk_post_author_id_user_id_fk` FOREIGN KEY (`author_id`) REFERENCES `user`(`id`)
);
CREATE TABLE `blog_category` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`name` text NOT NULL UNIQUE,
	`slug` text NOT NULL UNIQUE
);
CREATE INDEX `post_category_id_idx` ON `post` (`category_id`);
CREATE INDEX `post_author_id_idx` ON `post` (`author_id`);
