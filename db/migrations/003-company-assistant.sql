-- The assistant can be switched off per company. Existing companies keep it.
-- Run once on databases created before this change, BEFORE starting the new version. It is safe to run again.
USE [HelpDeskDB]
GO
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'[dbo].[EMPRESA]') AND name = N'asistenteHabilitado')
BEGIN
    ALTER TABLE [dbo].[EMPRESA] ADD [asistenteHabilitado] BIT NOT NULL CONSTRAINT [DF_EMPRESA_asistenteHabilitado] DEFAULT ((1));
END
GO
