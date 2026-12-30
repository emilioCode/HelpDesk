namespace HelpDesk.Core.Constants
{
    public static class Messages
    {
        public const string Saved = "Se guardó correctamente.";
        public const string Updated = "Se actualizó correctamente.";
        public const string Created = "Se creó correctamente.";
        public const string Modified = "Se modificó correctamente.";
        public const string OptionRequired = "Debe elegir una opción.";
        public const string FieldsRequired = "Faltan campos requeridos.";

        public static string AccountExists(string account) => $"La cuenta de usuario <b>{account}</b> ya existe.";

        public static string ServiceOrderTitle(string ticketNumber) => $"HelpDesk - Orden de servicio No.{ticketNumber}";
    }
}
