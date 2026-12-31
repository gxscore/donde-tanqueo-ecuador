# Security Specification — Dónde Tanqueo Ecuador

## 1. Data Invariants
1. **Identidad verificada en escrituras**: Toda escritura autenticada en Firestore exige `request.auth != null && request.auth.token.email_verified == true`.
2. **Separación de PII**: Los documentos en `/users/{userId}` contienen `email` y solo son legibles por `isOwner(userId)` o `isAdmin()`.
3. **Escalación de privilegios bloqueada**: Un usuario no puede auto-asignarse `role: 'admin'` ni `verificationStatus: 'verified'` en `/users/{userId}` al crear o actualizar su perfil.
4. **Integridad de propietarios de estación**: Solo `isAdmin()` o el propietario (`ownerUid == request.auth.uid`) pueden editar una estación o crear sucursales vinculadas a ella. Un propietario no puede cambiar `ownerUid` ni auto-verificarse (`verified: true`).
5. **Precios y reportes con procedencia estricta**: Todo `fuel_price`, `availability_report` y `queue_report` exige `source` perteneciente al catálogo oficial (`SOURCE_QIKSTARTS`, `SOURCE_OFFICIAL`, `SOURCE_STATION_OWNER`, `SOURCE_CITIZEN_REPORT`, `SOURCE_DEMO`), y `reportedByUid == request.auth.uid`.
6. **Integridad temporal**: `createdAt` y `updatedAt` se validan contra `request.time`.
7. **Lectura pública acotada a datos no sensibles**: Estaciones verificadas, precios aprobados, disponibilidad aprobada, filas aprobadas, marcas y combustibles son de lectura pública; PII, `audit_logs`, `sync_logs`, `sync_errors` y `external_sources` están restringidos a administradores (salvo `external_sources` que solo expone estado sin credenciales).

## 2. Dirty Dozen Payloads (Blocked with PERMISSION_DENIED)
1. Crear `/users/u1` con `role: "admin"` por un usuario no admin.
2. Actualizar `/users/u1` agregando un campo fantasma `isSuperAdmin: true`.
3. Leer `/users/u2` desde la sesión de `u1` (fuga de PII).
4. Listar `/users` sin ser administrador.
5. Crear `/stations/s1` con `ownerUid` distinto a `request.auth.uid` o `verified: true` sin ser admin.
6. Inyectar un ID inválido de 500 caracteres con espacios en `/stations/{stationId}`.
7. Crear `/fuel_prices/p1` con `pricePerGallon: -1` o `currency: "EUR"`.
8. Crear `/fuel_prices/p1` con `source: "SOURCE_OFFICIAL"` desde una cuenta no admin.
9. Actualizar `/stations/s1` cambiando `ownerUid` a otro usuario.
10. Crear `/favorites/f1` con `userId` de otra persona.
11. Escribir directamente en `/admins/attacker` o `/audit_logs/fake`.
12. Crear `/sync_logs/l1` o `/external_sources/qikstarts` sin permisos de administrador.
