-- Caducidad absoluta de la sesión: ninguna sesión vale más de 90 días desde su creación,
-- aunque se renueve por uso a diario. Better Auth solo conoce la renovación por uso, así que
-- el límite lo impone la base de datos y no depende de ningún hook de la aplicación.
CREATE FUNCTION "session_cap_absolute_expiry"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
	NEW."expires_at" := LEAST(NEW."expires_at", NEW."created_at" + interval '90 days');
	RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "session_cap_absolute_expiry"
BEFORE INSERT OR UPDATE OF "expires_at" ON "session"
FOR EACH ROW EXECUTE FUNCTION "session_cap_absolute_expiry"();
