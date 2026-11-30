UPDATE livros
SET deletado = false
WHERE deletado IS NULL;

ALTER TABLE livros
ALTER COLUMN deletado SET DEFAULT false;

ALTER TABLE livros
ALTER COLUMN deletado SET NOT NULL;
