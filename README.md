# Menú digital y Club Bosco

Un solo proyecto, un solo despliegue, cuatro pantallas. Arriba del menú hay una pestaña del Club con una
lucecita caramelo que parpadea: se toca (o se jala el menú hacia abajo) y la tarjeta aparece girando. Desde
la tarjeta, «‹ Menú» regresa al menú donde se quedó.

| Pantalla | Dirección | Para quién |
|---|---|---|
| **Menú** | `https://TU-SITIO/` | Clientes. Es el QR que ya está en las mesas. |
| **Tarjeta del Club** | `https://TU-SITIO/club` | Clientes. Su tarjeta de sellos. QR aparte, en el mostrador. |
| **Caja** | `https://TU-SITIO/caja` | Empleados. Entran con su PIN y sellan. |
| **Panel** | `https://TU-SITIO/admin` | Tú. Edita el menú y configura el Club. Contraseña `bosco2026`. |

Al panel también se llega tecleando la palabra `admin` con el menú abierto en una computadora.
Para imprimir el QR del mostrador: `https://TU-SITIO/qr`.

---

## Cómo ponerlo en línea (15 minutos, una sola vez)

### 1. Sube la carpeta a GitHub
1. Entra a [github.com](https://github.com) → **New repository** → nombre `bosco-menu` → **Private** (recomendado) → **Create repository**.
2. Sube todo el contenido de esta carpeta. Dos formas:
   - **GitHub Desktop** (recomendado): File → Add local repository → elige la carpeta → Publish.
   - **Desde el navegador:** en el repositorio vacío, **Add file → Upload files** y arrastra *todas* las carpetas y archivos (`api`, `css`, `js`, `img`, `art`, `fonts`, `data`, `dev`, `index.html`, `admin.html`, `package.json`, `vercel.json`, `README.md`, `.gitignore`). Luego **Commit changes**.

### 2. Despliega en Vercel
1. Entra a [vercel.com](https://vercel.com) (puedes iniciar sesión con tu cuenta de GitHub) → **Add New… → Project**.
2. Importa el repositorio `bosco-menu`. No cambies ninguna opción (Framework Preset: *Other*) → **Deploy**.
3. Al terminar verás la dirección del sitio, por ejemplo `https://bosco-menu.vercel.app`. **Ese es el enlace del menú y no cambiará** por más cambios que hagas después.

### 3. Conecta el almacenamiento (para que lo que publiques en el panel se guarde)
1. Dentro del proyecto en Vercel, abre **Storage** en el menú lateral.
2. **Create Storage** → elige **Blob** → **Continue**.
3. En *access* elige **Public**. ⚠️ Es obligatorio: las fotos del menú se sirven por su enlace público y con *Private* no se verían.
4. Nombre: `bosco-menu` → **Create a new Blob store**.
5. Deja marcados **Production** y **Preview** (y **Development** si vas a probar en tu computadora) → crear.
6. Pestaña **Deployments** → en el último despliegue, menú **⋯ → Redeploy**.

Listo. Abre el panel, entra con la contraseña y presiona **Publicar** una vez para guardar el menú inicial.

> Si entras al panel y ves un aviso amarillo que dice *“Falta conectar el almacenamiento”*, es que falta el paso 3.

### 4. (Opcional) Tu propio dominio
En Vercel: **Settings → Domains** → agrega `menu.boscocoffee.mx` (o el que tengas) y sigue las instrucciones. El enlace de Vercel sigue funcionando también.

---

## Cómo se usa el panel

- **Temporada:** un clic cambia todo el look del menú (Normal, Primavera, Verano, Halloween · Día de Muertos, Navidad): figuras, animaciones, la cinta de frases y detalles sobre las fotos y sobre el perrito. Se aplica a todos al publicar.
- **Productos y precios:** abre una categoría para cambiar nombres, precios, descripciones y fotos; agrega, oculta, reordena (arrastra ⋮⋮ o usa el menú ⋯) o elimina productos; agrega o elimina categorías.
- **Los consentidos, Portada, Personaliza tu bebida, Pet friendly, Visítanos y horario, Cinta de frases:** cada sección tiene sus textos e imágenes.
- **Vista previa:** a la derecha (en celular, con el botón *Vista previa*) ves el menú exactamente como lo verán los clientes mientras editas. Toca un producto o una sección en la vista previa para ir directo a editarla.
- **Publicar:** hasta que no presiones *Publicar*, nadie ve los cambios. El borrador se guarda en tu navegador, así que puedes cerrar y seguir después. *Deshacer* y *Descartar cambios* están arriba.
- **Color de fondo por sección:** cada categoría, Los consentidos, el aviso de temporada, Personaliza tu bebida, Pet friendly, Visítanos y la cinta tienen *Color de fondo*: colores de la marca, *Otro* para cualquier color y *Como siempre* para regresar al original. La letra se pone clara u oscura sola para que se lea (o la fijas con *Letra: Clara / Oscura*). Personaliza tu bebida ahora es vino rojizo por defecto.
- **Imágenes dentro de una sección (tipo Canva):** en una categoría, *Imágenes dentro de la sección → Agregar imagen* (o en el menú ⋯ de un producto, *Poner una imagen debajo*). Se abre una ventana con el menú real: arrastra la imagen para moverla, las bolitas de las esquinas cambian el tamaño y la de arriba la gira. Al lado eliges:
  - *Con espacio*: abre un hueco entre los productos y empuja lo de abajo (con *Espacio arriba y abajo*); arrástrala arriba o abajo para cambiarla de lugar.
  - *Libre*: queda donde la sueltes sin mover nada del menú.
  - *Atrás del texto* o *Enfrente del texto*, *Qué tan visible*, *Giro*, *Que flote*, *Duplicar* y *Eliminar*.
  En la vista previa también puedes tocar una imagen para abrirla. Hasta 12 por categoría; en el menú de los clientes las imágenes no estorban al tocar los productos y se ocultan al buscar.
- **Imágenes:** JPG, PNG o WebP; se reducen solas. Una imagen **PNG sin fondo** flota como las fotos originales; una foto normal se muestra recortada en círculo o arco.
- **Herramientas avanzadas** (al final): descargar un respaldo del menú, cargar un respaldo, volver al menú original, cerrar sesión. Además, cada publicación queda guardada en el almacenamiento (`data/history/`).

Los cambios publicados se ven de inmediato al abrir el menú; un celular que ya lo tenía abierto los ve en uno o dos minutos como máximo.

---

## Club Bosco: la tarjeta de sellos

### Encenderlo (una sola vez)

El Club guarda **datos personales** de tus clientes (su nombre y, si lo dan, su teléfono). Por eso **no**
puede usar el mismo almacén que el menú: ése es *público* y cualquiera con la dirección de un archivo
podría leerlo. El Club necesita uno **privado**, aparte. Son los mismos pasos que ya hiciste, cambiando
una opción:

1. En Vercel, abre tu proyecto → **Storage** en el menú lateral.
2. **Create Storage** → **Blob** → **Continue**.
3. En el acceso elige **Private**. ⚠️ Al revés que el del menú. No se puede cambiar después.
4. Nómbralo `bosco-club`.
5. Abre **Advanced Options** y pon el prefijo **CLUB**. Así las credenciales se llaman `CLUB_BLOB_STORE_ID`
   y no se confunden con las del menú. Si no ves esa opción, no pasa nada: el sistema detecta solo
   cualquier segundo almacén.
6. Conéctalo al proyecto con **Production** y **Preview** marcados.
7. **Deployments** → en el de hasta arriba, **⋯ → Redeploy**.

Para comprobarlo, entra al panel y abre la sección **Club Bosco**: si está encendido lo dice en verde, y
si falta algo te dice exactamente qué. Mientras tanto el menú sigue funcionando igual; el Club
simplemente muestra «todavía no está encendido» y nadie puede registrarse.

### Poner a andar el mostrador

1. En el panel, sección **Club Bosco** → **Empleados**: da de alta a cada barista con su **PIN de 4 a 8
   dígitos**. Uno distinto por persona: así cada sello y cada premio queda con nombre.
2. Abre `https://TU-SITIO/qr`, escribe tu dirección si tienes dominio propio e imprime la hoja. Esa es la
   que va en el mostrador.
3. En la tablet o el celular del mostrador abre `https://TU-SITIO/caja` y guárdalo en la pantalla de
   inicio. El turno dura 12 horas.

### Cómo funciona para el cliente

Desde el menú toca la pestaña de arriba (la de la lucecita) o jala el menú hacia abajo desde el tope; también
puede escanear el QR del mostrador. Se registra con **su nombre y/o el de su perrito y su celular** y ya
tiene tarjeta: sin descargar nada, sin contraseñas. La tarjeta se queda guardada en ese celular (y además en
una cookie del servidor, porque Safari borra lo guardado de los sitios que no se visitan en 7 días).

- **La tarjeta es 3D:** se gira con el dedo para verla completa (frente morado con el escudo del perrito y
  la letra de Bosco; reverso de papel crema con el QR). Al tocarla o con *Mostrar mi código* se voltea.
- **Que me registren en caja:** si prefiere que lo haga el barista, su celular muestra un QR; el barista lo
  escanea y le crea la tarjeta o le trae la que ya tenía. El celular la recibe solo, en segundos.
- **Un celular = una tarjeta.** Si intenta registrarse con un celular que ya tiene tarjeta, se le ofrece
  vincularla en caja en lugar de crear otra (así no pierde sus sellos).
- Una vez registrado, **arriba del menú aparece su tarjeta** con sus sellos y el aviso más reciente. Quien
  todavía no tiene tarjeta ve solo una pestañita con una huella colgando de un listón (se mece como péndulo y
  se puede jalar); los primeros 5 segundos salen anillos a su alrededor para llamar la atención.
- **Confirmación por SMS** del celular y **reingreso con código** si cerró su tarjeta (ver «Conectar SMS y carteras»).
- **Apple Wallet / Google Wallet, automático:** al crear o abrir la tarjeta se detecta el celular: en iPhone
  se manda a Apple Wallet y en Android a Google Wallet, sin botón. El celular siempre muestra su propia hoja
  de «Agregar» (ni Apple ni Google permiten guardar un pase sin ese toque). Si no la agregó, se intenta una
  vez más en otra visita.
- **Avisos al celular:** «¡Coco ganó un premio! 🐾», «¡Ganaste bebida de especialidad gratis! ☕» y
  «¡Te falta 1 sello!». Solo se mandan cuando algo cambia de verdad. Se activan con el botón *Activar* de la
  tarjeta. Funcionan en Android y computadoras; en iPhone (iOS 16.4+) solo si el cliente agregó la tarjeta a
  su pantalla de inicio (lo exige Apple; la tarjeta le explica cómo). Aunque no los active, el aviso le
  aparece en la tarjeta y en la pestaña del menú.
- **Un sello por visita**, uno extra si viene con su perrito y uno de bienvenida al registrarse.
- Mientras tiene la tarjeta abierta en el mostrador, **el sello le cae en la pantalla** en el momento en
  que el barista lo marca.

### Cómo funciona para el barista

Entra con su PIN (escribe los dígitos y toca **Entrar**) y tiene una sola pantalla: un botón grande para
**escanear**, y abajo un buscador por **código, nombre o teléfono**, con resultados desde la segunda letra. Si tienen un lector de QR USB o
Bluetooth, basta con apuntarlo al QR con el cursor en el buscador.

En cuanto escanea la tarjeta (o toca al cliente en el buscador) aparece la pantalla para sumar: **Agregar 1
sello**, **Agregar 2 sellos — viene con su perrito** o **Cancelar**. Un toque y queda. Con Cancelar ve la
ficha completa, desde donde se canjean los premios.
Después de sellar, la pantalla dice si se le mandó aviso a su celular.

- **QR de «registrarme en caja»:** al escanearlo se abre *Vincular celular*: *Tarjeta nueva* (nombre y/o
  perrito y celular) o *Ya tiene tarjeta* (búscala y vincúlala).
- **Cambió de celular:** botón *Cambió de celular* → le muestra un QR → el cliente lo escanea con el
  teléfono nuevo. Ese QR **sirve una sola vez**. El celular viejo deja de tener la tarjeta.

### Problemas que ya están resueltos

- Dos cajas sellando al mismo cliente a la vez (o el cliente editando sus datos mientras lo sellan) ya no
  pierden sellos, y un doble toque no canjea un premio dos veces.
- Los PIN de 5 a 8 dígitos ya se pueden escribir (antes la caja enviaba el PIN al llegar a 4).
- El panel no deja guardar dos empleados con el mismo PIN.
- La caja muestra cuántos sellos va a sumar según lo configurado en el panel.
- El QR de recuperación ya no se puede usar varias veces si alguien le toma foto.
- Si la tarjeta se pasó a otro celular, el anterior ya no la borra en silencio: le muestra su código y le
  ofrece vincularla en caja.
- La etiqueta «premio perrito» ya no se encima con el nombre; con más de 7 sellos la tarjeta usa dos filas,
  y si tiene más sellos que la meta lo indica.
- **Tarjetas repetidas con el mismo celular.** «Un celular = una tarjeta» se revisaba solo en el directorio
  compartido (`club/dir.json`); cuando una escritura del directorio se perdía, la tarjeta existía pero el
  sistema no la veía, el cliente se registraba otra vez y sus sellos quedaban repartidos. Además, el código
  del SMS podía llegar dos veces a la vez (el celular lo llena solo y el cliente toca «Confirmar») y se creaban
  dos tarjetas. Ahora cada celular tiene su propio archivo creado de forma atómica (`club/phone/…`), el código
  se consume una sola vez y la pantalla del código manda un solo envío. El panel detecta las repetidas y las
  **une** (se queda la más usada y recibe los sellos ganados en las demás) y rehace el directorio solo.
- Los códigos SMS que **no** se mandan (tope por celular, por conexión/Wi-Fi o la defensa contra fraude)
  ahora quedan en *Historial → Problemas*, con el motivo.

### Lo que puedes configurar desde el panel

Sellos por visita, el extra por perrito, los sellos de bienvenida, los **minutos mínimos entre sellos**
(para que nadie junte tres en la misma compra; el barista puede saltárselo y queda registrado), si se
pide el teléfono, los **premios** (nombre, cuántos sellos y si es para el cliente o para el perro), los
textos de la tarjeta y el aviso de privacidad.

La sección está en pestañas:

- **Clientes:** cuántos socios hay, sellos y premios en 30 días, **quién no viene desde hace más de dos
  semanas**, buscador, lista completa (y en CSV). Al tocar a un cliente: corregir nombre, perrito o celular,
  sumar o quitar sellos con un motivo, ver todo su historial y **borrar** su tarjeta. Arriba aparecen las
  tarjetas repetidas con el botón para unirlas.
- **Historial:** hoy, 7, 30 o 90 días. Tarjetas nuevas, sellos dados (y a quién), premios entregados,
  **cuánto selló cada empleado**, cambios hechos desde el panel, SMS enviados y los que no salieron.
- **Premios y reglas**, **Empleados** y **SMS y carteras**.

### Decisiones que tomé y puedes cambiar

- **10 sellos para una bebida de especialidad** (la tarjeta tiene 10 casillas). Cámbialo en el panel.
- **Premio para el perrito a los 4 sellos**, como segunda meta más cercana. Es el diferenciador de Bosco
  y hace que la primera recompensa llegue rápido.
- **Los premios son paradas de la tarjeta.** Canjear el premio del perrito no quita sellos: solo se marca con ✓.
  Al canjear el premio mayor la tarjeta vuelve a empezar y los sellos que sobraban se conservan (si tenía 12 y
  canjea la bebida de 10, empieza con 2). Si no canjeó el del perrito, se le guarda para después. El historial
  nunca se toca.
- **90 minutos entre sellos** por omisión.

### Cómo está protegido

- El QR de la tarjeta **cambia cada pocos minutos**: una captura compartida deja de servir enseguida.
- Solo un empleado con sesión iniciada puede mover puntos. Nunca el cliente.
- Los PIN se guardan cifrados (scrypt con sal), nunca en claro.
- Los datos de los socios viven en un almacén **privado**, que exige autenticación para cada lectura.
- La caja ve solo los últimos 4 dígitos del teléfono, no el número completo.
- Cada sello y cada canje queda registrado con quién lo hizo y a qué hora.

### Privacidad (LFPDPPP)

Solo se piden nombre y, opcionalmente, teléfono y el nombre de la mascota. El aviso de privacidad está
en la tarjeta y lo editas desde el panel. Si un cliente pide que borres su tarjeta, se hace desde el
panel (en la lista de socios) y desaparece junto con su historial.

---

## Conectar SMS y carteras

Las tres cosas son opcionales y se conectan con variables en Vercel (**Settings → Environment Variables**,
marcando *Production* y *Preview*, y luego **Deployments → ⋯ → Redeploy**). El panel, en **Club Bosco**,
dice con ✅ / ⚠️ qué está conectado y qué variable falta.

### Mensajes SMS (confirmar el celular y volver a entrar)

Con SMS conectado: al registrarse el cliente recibe un código de 6 dígitos para confirmar que el celular es
suyo, y si cerró su tarjeta (o cambió de celular) entra con **«Ya tengo tarjeta: entrar con mi celular»**: le
llega «Bosco: ¿quieres reingresar a tu tarjeta del Club? Introduce este codigo: 123456». En Android el código
se llena solo. **Todo eso ya está programado: solo falta conectar AWS** (o Twilio, que también funciona).

**Por qué AWS SNS:** cuesta **US$0.10 por SMS a México** (lista oficial de AWS) y para México no hay que rentar
número: se manda con un nombre de remitente (p. ej. «BOSCO»). Twilio cobra US$0.1819 por SMS más ~US$6.50 al
mes por el número.

**1. Cuenta y usuario de AWS (lo haces tú: es tu cuenta, con tu tarjeta)**
1. Crea la cuenta en [aws.amazon.com](https://aws.amazon.com) si no tienes.
2. **IAM → Users → Create user** (p. ej. `bosco-sms`), sin acceso a la consola.
3. **Permissions → Attach policies directly → Create policy**, en JSON:
   `{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":"sns:Publish","Resource":"*"}]}`.
   Así esas llaves solo sirven para mandar SMS, nada más.
4. En el usuario: **Security credentials → Create access key → Application running outside AWS**. Copia el
   *Access key ID* y el *Secret access key* (el secreto solo se ve esa vez).

**2. Saca la cuenta del «sandbox» y pon un tope de gasto**
1. En **Amazon SNS → Text messaging (SMS)** (región us-east-1), la cuenta nueva está en *sandbox*: solo manda a
   números verificados. Toca **Exit SMS sandbox** y llena el caso: uso **Transactional**, «códigos de
   verificación para la tarjeta de lealtad de una cafetería», país **México**, volumen mensual estimado.
2. En la misma pantalla: **Edit → Account spend limit**: pon un tope mensual (p. ej. **US$15**). Si tu cuenta
   empieza con US$1, pide el aumento en el mismo caso de soporte. Es el último freno: AWS deja de mandar al
   llegar a ese monto.
3. Opcional (más protección): **AWS End User Messaging SMS → Protect configurations**: crea una que permita solo
   México (y los países que atiendas) y márcala como predeterminada de la cuenta.

**3. Pon las llaves en Vercel** (proyecto bosco-menu → Settings → Environment Variables, Production y Preview)
- `SNS_ACCESS_KEY_ID` y `SNS_SECRET_ACCESS_KEY`: las del paso 1. (No se llaman `AWS_…`: Vercel reserva esos
  nombres.)
- `SNS_REGION`: `us-east-1` (o la región donde saliste del sandbox).
- `SNS_SENDER_ID`: `BOSCO` (opcional; en México se permite remitente con nombre).
- Luego **Deployments → ⋯ → Redeploy**.

**4. Compruébalo** en el panel → **Club Bosco**: debe decir ✅ *Mensajes SMS · AWS SNS*. Usa **Enviar SMS de
prueba** con tu celular; si algo falla, ahí dice qué (llaves, permiso, sandbox…).

#### Defensa contra «SMS pumping»
El fraude más común con SMS: un bot pide códigos a montones para números que alguien controla (casi siempre
rangos caros en otros países) y tú pagas cada mensaje. Nadie confirma esos códigos. Antes de mandar cualquier SMS:

| Capa | Por omisión | Variable para cambiarlo |
|---|---|---|
| Por número: uno cada 45 s, 5 al día | fijo | — |
| Por conexión: 40 por hora, 120 al día | fijo | — |
| Tope diario total | 150 SMS (≈ US$15) | `SMS_DAILY_MAX` |
| México por hora / por día | 60 / 300 | `SMS_HOME_HOUR`, `SMS_HOME_DAY` |
| Cada otro país por hora / por día | 2 / 5 | `SMS_INTL_HOUR`, `SMS_INTL_DAY` |
| Todos los otros países juntos | 15 al día | `SMS_INTL_TOTAL` |
| Números distintos del mismo rango (consecutivos) | 4 al día | `SMS_PER_RANGE` |
| Solo ciertos países | todos | `SMS_COUNTRIES=52,1` |
| Precio máximo por SMS (AWS no manda si cuesta más) | US$0.12 | `SNS_MAX_PRICE` |

Y la más efectiva, **por conversión**: si un país recibe 8 códigos o más y menos del 25 % se confirman, ese país
se bloquea solo 24 h. Si le pasa a México (20 o más y menos del 20 % confirmados), se pausa el SMS 6 h (o hasta
que toques **Reanudar** en el panel). Nadie entra sin código: ni para crear su tarjeta ni para volver a entrar.
Mientras tanto, el cliente toca «Que me registren en caja» y el barista lo da de alta.

En el panel ves cuántos SMS van hoy, por país y confirmados, el gasto estimado, lo que bloqueó la defensa y por
qué, y botones para **Desbloquear** o **Reanudar**. En una simulación de ataque con 150 intentos desde 150
conexiones y 12 países, solo salieron los SMS permitidos por los topes y ningún país sin confirmaciones pasó de 8.

En tu computadora (`npm run dev`) no se manda nada: el código aparece en pantalla.

### Apple Wallet paso a paso

Necesita una cuenta del **Apple Developer Program** (US$99 al año). No hace falta una Mac: todo se hace
desde el navegador y con un comando en esta carpeta.

1. **Cuenta.** En [developer.apple.com/programs/enroll](https://developer.apple.com/programs/enroll) inscríbete.
   Como persona física Apple suele aprobar en horas o 1–2 días; como empresa pide un número D-U-N-S y tarda más.
   El nombre que ve el cliente en el pase es «Bosco Coffee House» (lo pone el código), no el de la cuenta.
2. **Pass Type ID.** *Certificates, Identifiers & Profiles* → **Identifiers** → (+) → **Pass Type IDs** →
   descripción «Club Bosco», identificador `pass.mx.boscocoffee.club`.
3. **Llave y solicitud (CSR), en tu computadora:**
   `node dev/apple-wallet-setup.mjs csr` → crea `apple-wallet-secretos/pass.csr` y `pass.key`
   (esa carpeta no se sube a GitHub; guarda `pass.key` en un lugar seguro).
4. **Certificado.** *Certificates* → (+) → **Pass Type ID Certificate** → elige el Pass Type ID → sube
   `pass.csr` → descarga `pass.cer`. Baja también el intermedio **Worldwide Developer Relations G4** de
   [apple.com/certificateauthority](https://www.apple.com/certificateauthority/) (`AppleWWDRCAG4.cer`).
5. **Variables:** `node dev/apple-wallet-setup.mjs env ruta\pass.cer ruta\AppleWWDRCAG4.cer` → revisa que
   todo corresponda y escribe `apple-wallet-secretos/vercel-env.txt` con `APPLE_PASS_TYPE_ID`, `APPLE_TEAM_ID`,
   `APPLE_PASS_CERT`, `APPLE_PASS_KEY` y `APPLE_WWDR_CERT`.
6. (Opcional) `node dev/apple-wallet-setup.mjs test` → crea un `prueba.pkpass` firmado para abrir en un iPhone.
7. **Vercel** → *Settings* → *Environment Variables* → pega las 5 (Production y Preview) → *Deployments* →
   **Redeploy**. En el panel, *Club Bosco → SMS y carteras* debe decir ✅ Apple Wallet.

El pase lleva la franja de sellos, el código QR para la caja y el próximo premio. Cada vez que el barista
sella, el iPhone recibe la versión nueva y muestra «Tu tarjeta Bosco ahora tiene 5 sellos».

**Mismo diseño que la tarjeta, con la temporada.** El pase usa el escudo y la letra «bosco», el degradado,
el grano y el brillo del frente de la tarjeta, y los sellos dorados con el dibujo de la temporada (huella,
cempasúchil, acebo, sol o margarita) con su cinta y su motivo en la esquina. Al publicar otra temporada desde
el panel, los iPhone que tienen el pase lo reciben redibujado solos (en unos segundos o minutos).
Las imágenes base están en `art/wallet/` y salen de los mismos dibujos de la tarjeta: si cambia el diseño de
la tarjeta o se agrega una temporada, corre `node dev/wallet-art.mjs`, abre `http://localhost:3002/` y sube
`art/wallet/` a GitHub.

### Google Wallet

1. En [pay.google.com/business/console](https://pay.google.com/business/console) da de alta Bosco como
   emisor de **Google Wallet** (Google revisa la cuenta antes de publicarla).
2. En Google Cloud crea una **cuenta de servicio**, descarga su llave JSON y, en la consola de Wallet, dale
   acceso a esa cuenta de servicio.
3. En Vercel: `GOOGLE_WALLET_ISSUER_ID` y `GOOGLE_WALLET_SA` (el JSON completo, o en base64).

La primera vez se crea solo el programa «Club Bosco». Cada sello actualiza la tarjeta en Google Wallet, y los
premios llegan también como aviso de la cartera.

> Si tienes dominio propio, agrega `PUBLIC_URL` (p. ej. `https://menu.boscocoffee.mx`) para que las carteras
> usen esa dirección.

## Salir del panel sin publicar

Si intentas salir del panel (Cerrar sesión, el botón «atrás» o cerrar la pestaña) con cambios sin publicar,
la primera vez no sale: la página baja sola hasta lo que cambiaste y avisa que aún no está publicado. Si lo
intentas otra vez, pregunta **«¿Salir sin publicar los cambios?»**; al aceptar, lo cambiado se descarta y el
menú queda como estaba publicado. Al cerrar la pestaña o recargar, el navegador muestra su propio aviso (su
texto no se puede cambiar).

## Cambiar la contraseña
En Vercel: **Settings → Environment Variables → Add** → nombre `ADMIN_PASSWORD`, valor la nueva contraseña → **Save** → **Deployments → ⋯ → Redeploy**. (Si no existe esa variable, la contraseña es `bosco2026`.)

## Probarlo en tu computadora (opcional)
Con [Node.js](https://nodejs.org) instalado, dentro de la carpeta:
```
npm install
npm run dev
```
y abre `http://localhost:3000`. En modo local el menú se guarda en `.local-data` y el Club en
`.local-club`, en tu computadora, no en línea. Con `CLUB=off npm run dev` puedes ver cómo se comporta el
sitio antes de conectar el almacén del Club.

## Qué hay en cada carpeta
| Carpeta / archivo | Qué es |
|---|---|
| `index.html`, `js/menu.js`, `css/menu.css` | El menú. Se dibuja a partir del documento JSON publicado. |
| `js/seasons.js`, `css/seasons.css` | Las temporadas: adornos, animaciones y el sello de la tarjeta. |
| `admin.html`, `js/admin.js`, `css/admin.css` | El panel de administración. |
| `js/clubadmin.js` | La sección «Club Bosco» dentro del panel. |
| `club.html`, `js/club.js`, `css/club.css` | La tarjeta del cliente. |
| `caja.html`, `js/caja.js`, `css/caja.css` | La pantalla del mostrador. |
| `qr.html` | Hoja imprimible con el QR del Club. |
| `api/` | Funciones del servidor: `login`, `menu`, `publish`, `upload`, `status`, `club`, `caja`, `clubadmin`. |
| `api/_sms.js`, `api/_smsguard.js`, `api/_wallet.js`, `api/_png.js`, `api/wallet.js`, `api/applepass.js` | Códigos por SMS (AWS SNS o Twilio) y su defensa contra SMS pumping, Apple/Google Wallet y la imagen de los sellos de la cartera. |
| `js/clubtab.js`, `css/clubtab.css` | La pestaña del Club arriba del menú y la animación de la tarjeta. |
| `sw.js` | Recibe los avisos push y abre la tarjeta al tocarlos. |
| `api/_lib.js`, `api/_club.js`, `api/_push.js` | Código compartido. El guion bajo evita que Vercel los tome por funciones. |
| `data/menu.json` | El menú original, que se usa mientras no se haya publicado nada. |
| `img/`, `art/`, `fonts/` | Fotos recortadas, dibujos de la marca y tipografías. |
| `js/vendor/` | Dos librerías de terceros para los QR (licencias en `LICENSES.txt`). |
| `dev/server.mjs` | Servidor local para pruebas. |

## Notas
- El plan gratuito de Vercel (*Hobby*) está pensado oficialmente para uso personal; para un negocio Vercel pide el plan *Pro*. Funciona igual en los dos.
- Vercel Blob gratuito incluye espacio de sobra: el menú pesa unos 20 KB, cada foto 100–300 KB y cada
  socio del Club menos de 2 KB. Mil socios no llegan a 2 MB.
- Los almacenes de Blob son ilimitados en todos los planes, así que tener dos no cuesta extra.
- Si algún día cambias de proveedor, el menú (`index.html`) funciona en cualquier hosting estático; solo la carpeta `api/` está hecha para Vercel.
