# Contraseñas de usuarios desde el panel

## Objetivo
Que un superadministrador pueda dar acceso a un usuario: escribir o generar una contraseña nueva, o enviarle un correo con un enlace para que la establezca.

## Alcance
- Backend: dos endpoints solo para superadministradores.
- Panel: dos acciones en el detalle y en la edición del usuario.
- El enlace abre la página existente de la tienda, `/restablecer-contrasena`.

## Fuera de alcance
- Que cada administrador cambie su propia contraseña desde el panel.
- Enviar contraseñas por correo.
- `PATCH /profile/password` no cierra las demás sesiones (comportamiento previo).

## Criterios de aceptación
- CA1: el superadministrador escribe una contraseña de 8 a 50 caracteres y el usuario entra con ella; la anterior deja de servir.
- CA2: puede generar una contraseña aleatoria de 16 caracteres, verla y copiarla antes de guardar.
- CA3: al cambiarla se cierran las sesiones del usuario y se anulan sus enlaces pendientes. Reenviar el correo o cambiar la dirección también anula los enlaces anteriores.
- CA4: puede enviar un correo con un enlace de un solo uso, válido 24 horas, que lleva a establecer la contraseña.
- CA5: un administrador o un cliente recibe 403 y el panel no muestra las acciones.
- CA6: nadie cambia su propia contraseña por esta vía (400), porque no se pide la actual; sí puede enviarse el correo.
- CA7: no se envía correo a una cuenta inactiva (400); un usuario inexistente da 404.
- CA8: la contraseña no aparece en respuestas ni en registros; sí queda registro de quién hizo el cambio y a quién.
- CA9: al crear un usuario desde el panel se le envía solo un correo con un enlace de 24 horas para establecer su contraseña. Escribir una contraseña inicial es opcional. El registro en la tienda no envía este correo.

## Diseño técnico
- `PATCH /users/:id/password` con `{ newPassword }` → `{ message }`.
- `POST /users/:id/password-reset-email` → `{ message }`. Encola el correo; no confirma la entrega.
- El controlador vive en `auth` porque `AuthModule` ya importa `UsersModule`; al revés habría un ciclo.
- `PasswordResetService` concentra el cambio y los enlaces. Sin migraciones.
- La contraseña se genera en el navegador con `crypto.getRandomValues`; el servidor nunca la devuelve.

## Riesgos y preguntas abiertas
- El correo depende de `RESEND_API_KEY`, `RESEND_FROM_EMAIL` y `SITE_URL` en el servidor.
- La tienda envía la URL completa, con el token, a Google Analytics si está configurado. Ya ocurría con enlaces de 30 minutos; conviene corregirlo antes de publicar los de 24 horas.
- Una sesión de superadministrador robada aún puede crear otro superadministrador o cambiar su propio correo (comportamiento previo).
- El backend debe desplegarse antes que el panel.

## Plan
- T1: servicio y endpoints — `src/auth` — tests de servicio y de permisos [orquestador]
- T2: acciones del panel — `src/users` — test del generador y prueba en navegador [orquestador]
