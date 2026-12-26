using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.Mvc.ModelBinding.Metadata;
using System.Collections.Generic;
using System.Linq;

namespace HelpDesk.Responses
{
    // What ASP.NET itself says when it cannot accept what arrived, in Spanish like the rest of the notices.
    public static class SpanishModelState
    {
        public const string Title = "Datos no válidos";
        public const string Unreadable = "No se pudo leer el valor enviado. Revise el dato.";

        // The titles of the empty answers (NotFound(), Unauthorized()...), which ASP.NET fills in by itself.
        private static readonly Dictionary<int, string> StatusTitles = new Dictionary<int, string>
        {
            [400] = "Solicitud no válida",
            [401] = "No autorizado",
            [403] = "Acceso denegado",
            [404] = "No encontrado",
            [405] = "Método no permitido",
            [406] = "Formato de respuesta no disponible",
            [409] = "Conflicto",
            [415] = "Formato de datos no admitido",
            [422] = "No se pudieron procesar los datos",
            [500] = "Ocurrió un error inesperado"
        };

        public static void UseTitle(ApiBehaviorOptions options)
        {
            foreach (var status in StatusTitles)
            {
                if (options.ClientErrorMapping.TryGetValue(status.Key, out var error)) error.Title = status.Value;
            }
            var build = options.InvalidModelStateResponseFactory;
            options.InvalidModelStateResponseFactory = context =>
            {
                TranslateUnreadable(context.ModelState);
                var result = build(context);
                if (result is ObjectResult { Value: ProblemDetails problem }) problem.Title = Title;
                return result;
            };
        }

        // What the JSON reader says is technical and in English. It arrives here as an exception without a message
        // (see AllowInputFormatterExceptionMessages in Startup), and gets one the person can follow.
        private static void TranslateUnreadable(ModelStateDictionary modelState)
        {
            foreach (var entry in modelState)
            {
                var errors = entry.Value.Errors;
                if (!errors.Any(IsUnreadable)) continue;

                var others = errors.Where(error => !IsUnreadable(error)).ToList();
                errors.Clear();
                others.ForEach(errors.Add);
                // Once per field, however many times the reader complained about it.
                errors.Add(new ModelError(Unreadable));
            }
        }

        private static bool IsUnreadable(ModelError error) => error.Exception != null && string.IsNullOrEmpty(error.ErrorMessage);

        public static void UseMessages(DefaultModelBindingMessageProvider messages)
        {
            messages.SetMissingBindRequiredValueAccessor(field => $"Falta el valor de '{field}'.");
            messages.SetMissingKeyOrValueAccessor(() => "Falta un valor.");
            messages.SetMissingRequestBodyRequiredValueAccessor(() => "No se recibieron datos.");
            messages.SetValueMustNotBeNullAccessor(value => $"El valor '{value}' no es válido.");
            messages.SetAttemptedValueIsInvalidAccessor((value, field) => $"El valor '{value}' no es válido para '{field}'.");
            messages.SetNonPropertyAttemptedValueIsInvalidAccessor(value => $"El valor '{value}' no es válido.");
            messages.SetUnknownValueIsInvalidAccessor(field => $"El valor de '{field}' no es válido.");
            messages.SetNonPropertyUnknownValueIsInvalidAccessor(() => "El valor no es válido.");
            messages.SetValueIsInvalidAccessor(value => $"El valor '{value}' no es válido.");
            messages.SetValueMustBeANumberAccessor(field => $"'{field}' debe ser un número.");
            messages.SetNonPropertyValueMustBeANumberAccessor(() => "El valor debe ser un número.");
        }
    }
}
