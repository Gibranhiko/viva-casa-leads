# Viva Casa · Captación e inventario

## Prueba local

Usa Node 22 actualizado, npm, la CLI de Firebase y el Java que requiera esa versión de la CLI. El entorno se probó con Node 26, firebase-tools 14 y Java 21. En la raíz ejecuta `npm ci`, `npm --prefix functions ci` y `npm run local`. El comando inicia Auth, Firestore, Storage y Functions del proyecto ficticio `demo-viva-fase4` junto con Vite. Los puertos 5173, 9099, 8080, 9199 y 5001 deben estar libres. Abre http://127.0.0.1:5173/ usando esa dirección exacta.

- Entra por /comprar o /vender. Se registra el origen si el enlace trae utm_source, utm_campaign, utm_content, grupo o anuncio. Usa identificadores de campaña sin datos personales.
- En /asesores inicia sesión con admin@viva.test, asesor@viva.test o asesor2@viva.test y la contraseña local `VivaLocal-2026`. El administrador puede abrir /admin. El segundo asesor permite comprobar el aislamiento de inventarios.
- Los clientes se registran sin cuenta. Para comprobar un cruce guarda una compra y una casa del mismo municipio y colonia con precio dentro del presupuesto. Activa la ficha con el permiso del propietario y las condiciones confirmadas. Al pausar o exceder el presupuesto deja de contar.
- Los datos de prueba se pierden al apagar los emuladores. Las cuentas locales omiten TOTP y App Check exclusivamente en el entorno de emulación. El servidor comprueba el proyecto ficticio y los hosts de emulación. Nunca registres clientes reales en este entorno.
- Con los emuladores detenidos ejecuta `npm run test:rules` para probar las reglas y el servicio. Ejecuta `npm run lint` y `npm run build`. El directorio dist contiene la compilación de publicación. Ninguno de estos comandos publica.

## Antes de publicar

1. Validar en un proyecto aislado con cuenta de servicio dedicada y permisos mínimos sobre Firestore y el bucket. Ajustar los orígenes de Functions y CSP de Hosting para ese proyecto. Revisar IAM, dominios autorizados, API keys, App Check Enterprise e Identity Platform con correo verificado, registro por invitación y TOTP. Ensayar recuperación y revocación. No habilitar SMS.
2. Configurar en el entorno del cliente VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_APP_ID, VITE_APP_CHECK_KEY y VITE_PRIVACY_URL. La última debe apuntar al aviso HTTPS aprobado. Las variables VITE son públicas. No incluir credenciales privadas. En Firebase crear staff/{uid} con active booleano, name y role admin o advisor desde una herramienta administrativa. Desactivar staff antes de revocar sesiones. La sesión dura como máximo ocho horas.
3. Verificar el aviso de contacto vc-1 y la política de conservación. No se solicita NSS ni se permite descargarlo desde la API. Revisar registros y archivos históricos, revocar enlaces con tokens antiguos y examinar permisos de bucket por separado. El cambio de reglas por sí solo no invalida esos enlaces. Acordar con el responsable del negocio el tratamiento de documentos históricos y verificar el WhatsApp comercial antes de agregar un enlace público. No se envían mensajes automáticamente ni se autoriza la cesión de contactos.
4. Antes del corte, respaldar Firestore y los objetos referenciados por separado con acceso restringido. Restaurar en un proyecto aislado, verificar conteos, una muestra de referencias, fotos y permisos antes de aprobar el cambio. Las copias gestionadas y la recuperación histórica requieren configuración externa y presupuesto. La rama conserva las colecciones leads y seller-leads. El archivo es reversible y excluye del cruce. Las solicitudes previas sin autorización nueva permanecen fuera de requests.
5. Verificar índices y servicio en us-east1 con App Check activo. El servicio queda en pausa hasta configurar ENABLE_PORTAL=true en Functions. El cliente previo depende de acceso directo. Coordinar corte de reglas y Hosting en mantenimiento, probar todo el circuito con perfiles separados y confirmar cabeceras y alertas. Si falla, pausar altas y mantener las reglas cerradas. No restaurar el acceso público anterior.

## Controles de consumo

Las cuotas se aplican en el servidor por día o mes UTC. Los valores de entorno pueden bajarlas hasta cero. Las reservas fallidas cuentan de forma conservadora.

| Control | Valor predeterminado |
| --- | --- |
| MAX_INTAKE_ACTIONS_DAY / MONTH | 240 al día y 6,000 al mes, incluidos complementos |
| Registro por origen y número | 30 acciones por IP y 4 altas por número al día |
| MAX_PHOTOS_DAY / MONTH / TOTAL | 100, 3,000 y 14,000 reservas acumuladas sin reinicio automático |
| MAX_IMAGE_VIEWS_MONTH | 2,200 imágenes solicitadas |
| MAX_WORK_UNITS_DAY | 18,000 unidades, 50 por consulta de lista o ficha de propiedad y 5 por otras operaciones contabilizadas |
| MAX_STAFF_ACTIONS_DAY | 350 operaciones contabilizadas por cuenta |
| Ejecución | Mínimo cero y máximo dos instancias configuradas |

Las fotos pasan por el servicio, con cinco JPEG de hasta 200 KiB por ficha y eliminación de metadatos al procesar. Las vistas viajan en base64. Medir salida de Functions y tiempo de CPU de Sharp antes de extrapolar costos. Las cuotas de la app no detienen la facturación de Blaze, tráfico rechazado, Hosting ni evaluaciones de reCAPTCHA. Revisar el uso agregado a las 6,000 evaluaciones mensuales y frenar promoción a las 8,000. PAUSE_INTAKE=true pausa captación. Para apagar el servicio retirar ENABLE_PORTAL. Cambiar variables requiere aplicar una nueva revisión del servidor.

El administrador puede depurar un lote por vez desde el inventario. Se revisan hasta cinco trabajos de medios vencidos, 40 búsquedas temporales y 40 contadores caducos. Se comprueba la ficha antes de retirar archivos sin referencia. Las cargas parciales esperan un día y los reemplazos siete. Las referencias activas se conservan. Los contadores acumulados de fotos no se liberan al borrar.

## Alcance de los cruces

Una casa confirmada hace hasta siete días se compara con un máximo de 40 búsquedas por municipio y rango de precio, con antigüedad de hasta 30 días. La colonia se compara sin acentos si se especificó. Se consideran recámaras y pago. Los resultados parciales se identifican en la interfaz. Las coincidencias orientan al equipo y requieren revisión humana. Solo el administrador abre el contacto. El captador original se fija desde la sesión. La confirmación de comisión se registra al activar la ficha, sin liquidar pagos ni reasignar responsables.
