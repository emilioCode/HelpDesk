-- Fictional data of the end-to-end tests: one company, a root, an administrator, a technician and a customer. The orders are created by the tests.
-- The passwords come from the environment (sqlcmd reads $(NAME) from it). They are stored as text on purpose: the application replaces
-- them with a hash the first time each person signs in. Every address uses .example, a domain that cannot exist.
USE [HelpDeskDB]
GO
SET NOCOUNT ON;

-- The user of the development seed has a known password; nobody needs it here.
UPDATE [dbo].[USUARIO] SET [habilitado] = 0 WHERE [acceso] = 'ROOT' AND [cuenta_usuario] <> 'e2e.root';

DECLARE @company INT = (SELECT [id] FROM [dbo].[EMPRESA] WHERE [razon_social] = 'Taller Ficticio E2E');
IF @company IS NULL
BEGIN
    -- The mail goes to the catcher of docker-compose.mail.yml, never out.
    INSERT INTO [dbo].[EMPRESA] ([razon_social], [correo], [contrasena], [host], [port], [secuenciaticket], [habilitado], [limit])
    VALUES ('Taller Ficticio E2E', 'avisos@taller-e2e.example', '$(E2E_MAIL_PASSWORD)', 'mailpit', 1025, '1', 1, 5);
    SET @company = SCOPE_IDENTITY();

    INSERT INTO [dbo].[USUARIO] ([nombre], [cuenta_usuario], [contrasena], [acceso], [correo], [idEmpresa], [habilitado])
    VALUES ('Admin Ficticio', 'e2e.admin', '$(E2E_ADMIN_PASSWORD)', 'ADMINISTRADOR', 'admin@taller-e2e.example', @company, 1),
           ('Tecnico Ficticio', 'e2e.tecnico', '$(E2E_TECH_PASSWORD)', 'TECNICO', 'tecnico@taller-e2e.example', @company, 1);

    INSERT INTO [dbo].[CLIENTE] ([nombre], [contacto], [telefono], [rnc], [correo], [direccion], [idEmpresa], [habilitado])
    VALUES ('Cliente Ficticio E2E', 'Persona Inventada', '000-000-0000', '000000000', 'cliente@cliente-e2e.example', 'Calle Inventada 0', @company, 1);
END

-- A root of the tests, with its own password, for what only root can do.
IF NOT EXISTS (SELECT 1 FROM [dbo].[USUARIO] WHERE [cuenta_usuario] = 'e2e.root')
    INSERT INTO [dbo].[USUARIO] ([nombre], [cuenta_usuario], [contrasena], [acceso], [correo], [idEmpresa], [habilitado])
    VALUES ('Root Ficticio', 'e2e.root', '$(E2E_ROOT_PASSWORD)', 'ROOT', 'root@taller-e2e.example',
            (SELECT [id] FROM [dbo].[EMPRESA] WHERE [razon_social] = 'Taller Ficticio E2E'), 1);
PRINT 'E2E data ready.';
GO
