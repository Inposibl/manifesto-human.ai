# Dependencias

Las versiones están fijadas en `package.json` y `package-lock.json`.

| Paquete | Versión | Licencia | Para qué se usa |
| --- | --- | --- | --- |
| parse5 | 8.1.1 | MIT | Leer el HTML de origen durante la importación y la compilación |
| entities (necesario para parse5) | ver `package-lock.json` | BSD-2-Clause | Referencias de caracteres |
| @fontsource-variable/figtree | 6.0.1 | OFL-1.1 | Fuente de la interfaz, servida desde el sitio |
| @fontsource-variable/source-serif-4 | 6.0.3 | OFL-1.1 | Fuente de lectura, servida desde el sitio |

El sitio publica ambas licencias de fuentes como `/assets/OFL-figtree.txt` y `/assets/OFL-source-serif-4.txt`. El archivo sin conexión contiene las fuentes, así que también contiene ambas licencias. Ningún paquete se ejecuta en el navegador.
