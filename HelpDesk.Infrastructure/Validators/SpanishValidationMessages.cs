using FluentValidation;
using System.Collections.Generic;
using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Runtime.CompilerServices;

namespace HelpDesk.Infrastructure.Validators
{
    // What the validators say reaches the person as it is, so it is in Spanish, with the name each field has on the screens.
    // The keys of the errors (the names of the properties) do not change.
    internal static class SpanishValidationMessages
    {
        private static readonly Dictionary<string, string> FieldNames = new Dictionary<string, string>
        {
            ["Acceso"] = "Acceso",
            ["Cantidad"] = "Cantidad",
            ["Contrasena"] = "Contraseña",
            ["Correo"] = "Correo",
            ["CuentaUsuario"] = "Cuenta de usuario",
            ["Descripcion"] = "Descripción",
            ["Direccion"] = "Dirección",
            ["FallaReportada"] = "Falla reportada",
            ["Host"] = "Servidor de correo",
            ["IdCliente"] = "Cliente",
            ["IdEmpresa"] = "Empresa",
            ["IdSolicitud"] = "Orden",
            ["IdUsuario"] = "Usuario",
            ["Marca"] = "Marca",
            ["Modelo"] = "Modelo",
            ["NoAutorizacion"] = "Número de autorización",
            ["NoSerial"] = "Número de serial",
            ["Nombre"] = "Nombre",
            ["NumDocumento"] = "Número de documento",
            ["RazonSocial"] = "Razón social",
            ["Rnc"] = "RNC",
            ["SectorComercial"] = "Sector comercial",
            ["Secuenciaticket"] = "Secuencia de órdenes",
            ["Telefono"] = "Teléfono",
            ["Texto"] = "Texto",
            ["TipoServicio"] = "Tipo de servicio",
            ["TipoSolicitud"] = "Tipo de solicitud",
            ["Url"] = "Dirección web"
        };

        // Runs once, when the assembly is loaded, so every validator (also one built by a test) speaks the same way.
        [ModuleInitializer]
        [SuppressMessage("Usage", "CA2255", Justification = "This library belongs to this application only, and its tests rely on it too.")]
        internal static void Apply()
        {
            ValidatorOptions.Global.LanguageManager.Culture = new CultureInfo("es");
            ValidatorOptions.Global.DisplayNameResolver = (type, member, expression) =>
                member != null && FieldNames.TryGetValue(member.Name, out var name) ? name : null;
        }
    }
}
