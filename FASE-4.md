# Viva Casa · Captación e inventario

## Prueba local

Usa Node 22 actualizado, npm, la CLI de Firebase y el Java que requiera esa versión de la CLI. El entorno se probó con Node 26, firebase-tools 14 y Java 21. En la raíz ejecuta `npm ci`, `npm --prefix functions ci` y `npm run local`. El comando inicia Auth, Firestore, Storage y Functions del proyecto ficticio `demo-viva-fase4` junto con Vite. Los puertos 5173, 9099, 8080, 9199 y 5001 deben estar libres. Abre http://127.0.0.1:5173/ usando esa dirección exacta.

- Entra por /comprar o /vender. Se registra el origen si el enlace trae utm_source, utm_campaign, utm_content, grupo o anuncio. Usa identificadores de campaña sin datos personales.
- En /asesores inicia sesión con admin@viva.test, asesor@viva.test o asesor2@viva.test y la contraseña local `VivaLocal-2026`. El administrador puede abrir /admin. El segundo asesor permite comprobar el aislamiento de inventarios.
- Los clientes se registran sin cuenta. Para comprobar un cruce guarda una compra y una casa del mismo municipio y colonia con precio dentro del presupuesto. Activa la ficha con el permiso del propietario y las condiciones confirmadas. Al pausar o exceder el presupuesto deja de contar.
- Los datos de prueba se pierden al apagar los emuladores. Las cuentas locales omiten TOTP y App Check exclusivamente en el entorno de emulación. El servidor comprueba el proyecto ficticio y los hosts de emulación. Nunca registres clientes reales en este entorno.
- Con los emuladores detenidos ejecuta `npm run test:rules` para probar las reglas y el servicio. Ejecuta `npm run lint` y `npm run build`. El directorio dist contiene la compilación de publicación. Ninguno de estos comandos publica.

## Flujo de trabajo

El arranque local crea diez compras, tres solicitudes de venta y ocho casas. La ficha de Contry está en pausa y vinculada a Elena. Marisol, Diego, Nora, Paula, Sofía, Valeria y Andrés tienen opciones. Iván queda por debajo del precio, René requiere Infonavit en una casa de contado y Luz necesita confirmar presupuesto. Los datos son ficticios. Las cuentas de prueba, el cargador de ejemplos y los emuladores se limitan al desarrollo.

1. El cliente envía zona, presupuesto o valoración, nombre, teléfono y autorización en dos pasos. Durante 30 minutos puede agregar datos opcionales una vez. Las respuestas del vendedor pueden generar alertas, pero no acreditan una revisión del equipo.
2. Desde /equipo, administración asigna un contacto. Cada asesor ve sus inmuebles y únicamente los contactos asignados. Puede registrar seguimiento, actualizar preferencias, anotar acuerdos y preparar una casa. El expediente histórico completo, las reasignaciones y los duplicados quedan reservados al admin. La reasignación no transfiere la captación de un inmueble.
3. El inventario requiere verificar dirección, titularidad, ocupación, predial y crédito para activar una casa. Hay que confirmar autorización, disponibilidad y condiciones de comisión. Las incidencias críticas impiden la activación. Los adeudos y otros avisos quedan visibles para revisión humana. Un cambio relevante en la solicitud vinculada pausa el inmueble.
4. Un envío repetido con la misma clave es idempotente. Dos solicitudes independientes de venta pueden proceder del mismo número. Se conservan y se marca una posible repetición. Al guardar un domicilio completo, una transacción reserva municipio, colonia, calle, exterior e interior normalizados. Departamentos requieren interior para activar. Los duplicados quedan pendientes de revisión administrativa, sin transferir la captación ni combinar datos automáticamente. Las variantes de domicilio que no coincidan requieren revisión manual.
5. El captador puede pedir seguimiento al admin desde una propiedad sin ver teléfonos de compradores no asignados. El responsable del comprador puede ver opciones de otros asesores con zona, características y precio. En los cruces ajenos el servidor omite la identidad del captador, dirección, fotos, propietario e identificador real del inmueble. La administración puede identificar ambas partes. Las etapas y acuerdos se guardan por comprador y casa. El filtro de vencimientos considera la próxima cita o fecha de contacto de los registros cargados.
6. Los estados de seguimiento no envían mensajes, reservan citas externas ni liquidan comisiones. Al cerrar o retirar una operación, pausa la propiedad y actualiza la búsqueda según corresponda. Los cruces caducan por tiempo, no acreditan elegibilidad financiera ni sustituyen la verificación humana.

## Probar colaboraciones

En /asesores las cuentas ficticias externo@viva.test (Claudia) y externo2@viva.test (Jorge) usan la misma contraseña de desarrollo del resto del equipo. Cierra sesión antes de cambiar de perfil.

1. Claudia tiene una casa de $995,000 en Monteverde. En Compras, abre a Valeria y selecciona Cruces. Pide colaboración para la opción de Linda Vista de $1,780,000.
2. Jorge captó esa casa. Ve el número de búsquedas compatibles, sin los contactos. En Compras tiene a Andrés, con una solicitud ya preparada para la casa de Claudia.
3. En el inventario del administrador abre Solicitudes de colaboración. Revisa el comprador y la propiedad. Marcar atendida cierra el pendiente administrativo sin enviar mensajes, revelar identidades ni acordar una comisión.
4. En el perfil externo usa Nuevo comprador para crear una búsqueda. El asesor confirma que cuenta con permiso para compartir los datos con Viva Casa. El servidor conserva su identidad como captador y responsable. La confirmación es una declaración del asesor, no una verificación independiente del comprador.

Los externos requieren una cuenta autorizada y activa de tipo external. Se crean manualmente por el mismo canal administrativo que el personal interno. No se les asignan clientes públicos ni se reasignan sus compradores. Los cruces externos se gestionan por medio de Viva Casa. Los asesores internos conservan el seguimiento de sus compradores asignados. El sistema no valida licencias ni formaliza convenios, y los datos visibles de una oferta podrían permitir reconocerla en anuncios públicos.

## Antes de publicar

1. Validar en un proyecto aislado con cuenta de servicio dedicada y permisos mínimos sobre Firestore y el bucket. Ajustar los orígenes de Functions y CSP de Hosting para ese proyecto. Revisar IAM, dominios autorizados, API keys, App Check Enterprise e Identity Platform con correo verificado, registro por invitación y TOTP. Ensayar recuperación y revocación. No habilitar SMS.
2. Configurar en el entorno del cliente VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_APP_ID, VITE_APP_CHECK_KEY y VITE_PRIVACY_URL. La última debe apuntar al aviso HTTPS aprobado. Las variables VITE son públicas. No incluir credenciales privadas. En Firebase crear staff/{uid} con active booleano, name y role admin, advisor o external desde una herramienta administrativa. Desactivar staff antes de revocar sesiones. La sesión dura como máximo ocho horas.
3. Verificar el aviso de contacto vc-1 y la política de conservación. No se solicita NSS ni se permite descargarlo desde la API. Revisar registros y archivos históricos, revocar enlaces con tokens antiguos y examinar permisos de bucket por separado. El cambio de reglas por sí solo no invalida esos enlaces. Acordar con el responsable del negocio el tratamiento de documentos históricos y verificar el WhatsApp comercial antes de agregar un enlace público. No se envían mensajes automáticamente ni se autoriza la cesión de contactos.
4. Antes del corte, respaldar Firestore y los objetos referenciados por separado con acceso restringido. Restaurar en un proyecto aislado, verificar conteos, una muestra de referencias, fotos y permisos antes de aprobar el cambio. Las copias gestionadas y la recuperación histórica requieren configuración externa y presupuesto. La rama conserva las colecciones leads y seller-leads. Antes de habilitar cruces, revisa las propiedades previas sin clave de domicilio. Se muestran en pausa hasta que el equipo las complete y reactive. El archivo es reversible y excluye del cruce. Las solicitudes previas sin autorización nueva permanecen fuera de requests.
5. Verificar índices y servicio en us-east1 con App Check activo. El servicio queda en pausa hasta configurar ENABLE_PORTAL=true en Functions. El cliente previo depende de acceso directo. Coordinar corte de reglas y Hosting en mantenimiento, probar todo el circuito con perfiles separados y confirmar cabeceras y alertas. Si falla, pausar altas y mantener las reglas cerradas. No restaurar el acceso público anterior.

## Controles de consumo

Las cuotas se aplican en el servidor por día o mes UTC. Los valores de entorno pueden bajarlas hasta cero. Las reservas fallidas cuentan de forma conservadora.

| Control | Valor predeterminado |
| --- | --- |
| MAX_INTAKE_ACTIONS_DAY / MONTH | 240 al día y 6,000 al mes, incluidos complementos |
| Registro por origen y número | 30 acciones por IP y 4 altas por número al día |
| MAX_PHOTOS_DAY / MONTH / TOTAL | 100, 3,000 y 14,000 reservas acumuladas sin reinicio automático |
| MAX_IMAGE_VIEWS_MONTH | 2,200 imágenes solicitadas |
| MAX_WORK_UNITS_DAY | 18,000 unidades, 115 por expediente, petición de colaboración o seguimiento, 55 por consultas de listas e inventario y 8 por otras operaciones contabilizadas |
| MAX_STAFF_ACTIONS_DAY | 350 operaciones contabilizadas por cuenta |
| Ejecución | Mínimo cero y máximo dos instancias configuradas |

Las fotos pasan por el servicio, con cinco JPEG de hasta 200 KiB por ficha y eliminación de metadatos al procesar. Las vistas viajan en base64. Medir salida de Functions y tiempo de CPU de Sharp antes de extrapolar costos. Las cuotas de la app no detienen la facturación de Blaze, tráfico rechazado, Hosting ni evaluaciones de reCAPTCHA. Revisar el uso agregado a las 6,000 evaluaciones mensuales y frenar promoción a las 8,000. PAUSE_INTAKE=true pausa captación. Para apagar el servicio retirar ENABLE_PORTAL. Cambiar variables requiere aplicar una nueva revisión del servidor.

El administrador puede depurar un lote por vez desde el inventario. Se revisan hasta cinco trabajos de medios vencidos, 40 búsquedas temporales y 40 contadores caducos. Se comprueba la ficha antes de retirar archivos sin referencia. Las cargas parciales esperan un día y los reemplazos siete. Las referencias activas se conservan. Los contadores acumulados de fotos no se liberan al borrar.

## Alcance de los cruces

Una casa confirmada hace hasta siete días se compara con un máximo de 40 búsquedas por municipio y rango de precio, con antigüedad de hasta 30 días. La colonia se compara sin acentos si se especificó. Se consideran recámaras y pago. Los resultados parciales se identifican en la interfaz. Las coincidencias orientan al equipo y requieren revisión humana. Solo el administrador abre el contacto. El captador original se fija desde la sesión. La confirmación de comisión se registra al activar la ficha, sin liquidar pagos ni reasignar responsables.
