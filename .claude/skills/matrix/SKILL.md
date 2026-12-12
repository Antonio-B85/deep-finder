---
name: matrix
description: Guía visual "Matrix" para crear o modificar cualquier componente o pantalla del frontend React (estilos, layout, tokens, estados). Úsala siempre que se escriba o revise interfaz. No aplica al motor, a la API ni a archivos que no sean interfaz.
---

# Matrix — guía estética del frontend

Interfaz oscura, técnica y densa, con aire de terminal o de panel de operaciones.
Todo descansa en una sola superficie oscura, una tipografía monoespaciada, bordes finos
y **un único acento verde** reservado para lo interactivo.

> Origen: inspirada en el estilo Matrix de TypeUI (typeui.sh/design-skills/matrix).
> Referencia documental únicamente: no consultar, descargar ni enlazar en tiempo de
> ejecución ni desde la aplicación.

## 1. Principios
1. **Solo oscuro.** No existe tema claro: ni tarjetas blancas, ni modales claros, ni secciones alternadas.
2. **Superficie continua.** Toda la app usa el mismo fondo; las capas se separan con bordes y ligeros cambios de tono, no con color decorativo.
3. **Un solo acento.** El verde marca acción, foco, selección y estado "en vivo". Nada de azules, morados ni neón adicionales.
4. **Plano.** Sin sombras, sin efecto vidrio ni desenfoque, sin brillos y sin degradados como superficie.
5. **Densidad ordenada.** Mucha información, pero alineada a una rejilla y fácil de recorrer con la vista.

## 2. Tokens (variables CSS)
Usa siempre los roles semánticos, nunca valores sueltos.

```css
:root {
  /* superficies */
  --canvas:          #0B0C14;
  --surface-base:    #0B0C14;
  --surface-raised:  #10121C;
  --surface-inset:   #07080E;   /* inputs, zonas de código, áreas densas */

  /* texto */
  --text-primary:    #F3F5F4;
  --text-secondary:  #A7B0AC;
  --text-muted:      #6F7A75;

  /* bordes */
  --border-hairline: rgba(243, 245, 244, 0.14);
  --border-strong:   rgba(243, 245, 244, 0.28);

  /* acento */
  --accent:          #2DB58A;
  --accent-soft:     rgba(45, 181, 138, 0.14);
  --focus-ring:      #2DB58A;

  /* semánticos (solo para estados reales) */
  --success:         #16A34A;
  --warning:         #D97706;
  --danger:          #DC2626;

  /* tipografía */
  --font-mono: "Space Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;

  /* espaciado (base 4px) */
  --space-1: 4px;  --space-2: 8px;  --space-3: 12px;
  --space-4: 16px; --space-6: 24px; --space-8: 32px;

  /* radios */
  --radius-none: 0;
  --radius-sm:   2px;   /* por defecto */
  --radius-md:   4px;   /* excepcional */
}
```

## 3. Tipografía
- **Space Mono** para todo: cuerpo, títulos, etiquetas, datos y código.
- Escala: **12 / 14 / 16 / 20 / 24 / 32 px**. Cuerpo e inputs a 16; tablas y navegación a 14; metadatos a 12.
- Pesos: 400 (texto y datos), 500 (botones y navegación), 600 (cabeceras de panel), 700 (títulos). Nada de pesos finos.
- Datos: `font-variant-numeric: tabular-nums`, números alineados a la derecha, decimales alineados; marcas de tiempo a 12px en tono atenuado.
- Mayúsculas con `letter-spacing: 0.06em` solo en etiquetas cortas, badges y pestañas. Los párrafos van en tipo oración.
- Limita el ancho de los bloques de texto: la fuente monoespaciada ocupa mucho a lo ancho.

## 4. Geometría y estructura
- Bordes de **1px**: `--border-hairline` por defecto y `--border-strong` para lo seleccionado o enfocado.
- Esquinas de **2px** por defecto; 0 en paneles de terminal y tablas a ancho completo. Nada de píldoras ni radios grandes.
- Espaciado solo de la escala: compacto (4–8) en tablas, logs y menús; amplio (24–32) entre regiones de página y en modales.

## 5. Componentes
- **Botones:** primario con relleno o borde verde y texto de alto contraste; secundario oscuro con contorno fino; terciario como acción en línea; destructivo con `--danger`. Etiquetas concretas ("Iniciar auditoría", "Guardar configuración"), nunca "Enviar" ni "Aceptar" a secas.
- **Paneles:** fondo oscuro, borde fino, radio de 2px, padding compacto y cabecera clara. Se ven como módulos de un instrumento, no como tarjetas flotantes.
- **Inputs:** fondo `--surface-inset`, borde fino, etiqueta siempre visible (el placeholder no sustituye a la etiqueta) y error vinculado al campo.
- **Navegación:** barra lateral o pestañas compactas; el elemento activo lleva verde **y además** un indicador (barra, subrayado o fondo `--accent-soft`).
- **Tablas:** filas compactas, separadores finos, cabecera fija cuando ayude, hover con `--surface-raised` o `--accent-soft`, fila seleccionada con indicador verde y scroll horizontal en pantallas estrechas.
- **Badges:** radio de 2px, borde fino, texto corto en mayúsculas y siempre con texto, no solo un punto de color.
- **Alertas:** fondo oscuro con borde o franja del color semántico, título claro e indicación de cómo resolver.
- **Modales:** panel oscuro con borde fino, foco atrapado, cierre con Escape y foco devuelto al disparador.
- **Gráficos:** fondo oscuro, rejilla atenuada y verde para la serie principal; varias series se distinguen también por trazo o etiqueta.
- **Carga:** esqueletos o texto de progreso ("Escaneando archivos…") sin cambiar el tamaño del layout.
- **Vacío:** título, una frase que explique qué falta y, si procede, una sola acción. Sin ilustraciones.

## 6. Estados obligatorios
Todo elemento interactivo define: **default, hover, focus-visible, active, disabled, loading** y, cuando aplique, **empty** y **error**.
- `focus-visible`: `outline: 2px solid var(--focus-ring); outline-offset: 2px;`
- `disabled`: texto y borde atenuados, sin cambio en hover, pero comprensible.
- `loading`: mantiene el ancho del control.

## 7. Accesibilidad
- Contraste WCAG 2.2 AA sobre fondo oscuro, incluido el texto atenuado, el verde y los colores semánticos.
- El color nunca es la única señal: añade texto, icono con etiqueta o un cambio de estructura.
- Todo se puede usar con teclado y el foco siempre se ve.
- Respeta `prefers-reduced-motion`; transiciones cortas y funcionales, sin destellos.
- HTML semántico antes que ARIA.

## 8. Anti-patrones
- Superficies claras o fondos alternados claro/oscuro.
- Más de un color de acento, o verde en cada borde e icono.
- Sombras, efecto vidrio, desenfoque, brillos de neón o degradados.
- Radios grandes, píldoras, bordes gruesos decorativos.
- "Lluvia de código" u otros efectos "hacker" decorativos.
- Texto gris de bajo contraste en información importante.
- Espaciados que no estén en la escala.
- Etiquetas vagas o estados que dependen solo del color.
