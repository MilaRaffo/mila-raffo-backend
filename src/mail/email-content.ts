export const BRAND = 'MilaRaffo';

/** Un correo se guarda en la cola por bloques y se convierte en texto y HTML al enviarlo. */
export interface EmailContent {
  title: string;
  /** Lo que se lee junto al asunto en la bandeja de entrada. */
  preview?: string;
  photo?: boolean;
  blocks: EmailBlock[];
}

export type EmailBlock =
  | { type: 'text'; text: string; strong?: string }
  | { type: 'note'; text: string; link?: EmailLink }
  | { type: 'button'; label: string; url: string }
  | { type: 'divider' }
  | { type: 'highlight'; label: string; value: string }
  | {
      type: 'rows';
      rows: {
        label: string;
        detail?: string;
        value: string;
        strong?: boolean;
      }[];
    }
  | { type: 'fields'; fields: { label: string; value: string }[] };

interface EmailLink {
  label: string;
  url: string;
}

const CONTACT_EMAIL = 'hola@milaraffo.com';

export const siteUrl = () => process.env.SITE_URL || 'http://localhost:3001';

export const soles = (amount: number | string) =>
  `S/ ${Number(amount).toFixed(2)}`;

export const contactNote = (text: string): EmailBlock => ({
  type: 'note',
  text,
  link: { label: CONTACT_EMAIL, url: `mailto:${CONTACT_EMAIL}` },
});

export const ordersButton = (): EmailBlock => ({
  type: 'button',
  label: 'Ver mi pedido',
  url: `${siteUrl()}/perfil/pedidos`,
});

export const serializeEmail = (content: EmailContent) =>
  JSON.stringify(content);

/** Devuelve null si el correo se encoló como texto simple, antes de tener diseño. */
export const parseEmail = (body: string): EmailContent | null => {
  if (!body.startsWith('{')) return null;
  try {
    const content = JSON.parse(body) as EmailContent;
    return Array.isArray(content.blocks) ? content : null;
  } catch {
    return null;
  }
};

const textLink = ({ label, url }: EmailLink) => {
  const target = url.replace('mailto:', '');
  return label === target ? target : `${label}: ${target}`;
};

const textBlock = (block: EmailBlock): string => {
  switch (block.type) {
    case 'text':
      return [block.strong, block.text].filter(Boolean).join(' ');
    case 'note':
      return block.link
        ? `${block.text} ${textLink(block.link)}`
        : block.text;
    case 'button':
      return `${block.label}: ${block.url}`;
    case 'divider':
      return '---';
    case 'highlight':
      return `${block.label}: ${block.value}`;
    case 'rows':
      return block.rows
        .map(
          ({ label, detail, value }) =>
            `${label}${detail ? ` (${detail})` : ''}: ${value}`,
        )
        .join('\n');
    case 'fields':
      return block.fields
        .map(({ label, value }) => `${label}: ${value}`)
        .join('\n');
  }
};

export const renderText = ({ title, blocks }: EmailContent) =>
  [title, ...blocks.map(textBlock), `${BRAND}\n${siteUrl()}`].join('\n\n');

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ENTITIES[char]);

const multiline = (value: string) => escape(value).replace(/\r?\n/g, '<br>');

const COLOR = {
  ink: '#2A1A12',
  text: '#4B3B32',
  soft: '#6B5A50',
  brand: '#EC7C43',
  // El blanco sobre el naranja de la marca no se lee bien: botones y enlaces van en cuero.
  leather: '#9A4517',
  stitch: '#F2B592',
  cream: '#FBF4EE',
  sand: '#F6E9DF',
};

// Gmail y Outlook no aceptan hojas de estilo completas: cada elemento lleva las suyas.
const font = (weight: number, size: number, color: string) =>
  `font-family:Raleway,'Helvetica Neue',Arial,sans-serif;font-size:${size}px;line-height:1.55;font-weight:${weight};color:${color};font-variant-numeric:lining-nums`;

const TABLE =
  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';

const anchor = ({ label, url }: EmailLink) =>
  `<a href="${escape(url)}" style="color:${COLOR.leather};word-break:break-all">${escape(label)}</a>`;

const htmlBlock = (block: EmailBlock): string => {
  switch (block.type) {
    case 'text':
      return `<p style="margin:0 0 16px;${font(400, 16, COLOR.text)}">${block.strong ? `<strong style="font-weight:600;color:${COLOR.ink}">${escape(block.strong)}</strong> ` : ''}${multiline(block.text)}</p>`;
    case 'note':
      return `<p style="margin:0 0 10px;${font(400, 14, COLOR.soft)}">${multiline(block.text)}${block.link ? ` ${anchor(block.link)}` : ''}</p>`;
    case 'button':
      return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0"><tr><td bgcolor="${COLOR.leather}" style="border-radius:6px"><a href="${escape(block.url)}" style="display:inline-block;padding:13px 30px;text-decoration:none;${font(600, 16, '#ffffff')}">${escape(block.label)}</a></td></tr></table>`;
    case 'divider':
      return `<div style="border-top:2px dashed ${COLOR.stitch};margin:28px 0;font-size:0;line-height:0">&nbsp;</div>`;
    case 'highlight':
      return `${TABLE} style="margin:8px 0"><tr><td bgcolor="${COLOR.cream}" style="padding:16px 20px;border-radius:6px;${font(400, 14, COLOR.soft)}">${escape(block.label)}<br><span style="word-break:break-word;${font(600, 20, COLOR.ink)}">${escape(block.value)}</span></td></tr></table>`;
    case 'rows':
      return `${TABLE}>${block.rows
        .map(({ label, detail, value, strong }) => {
          const style = strong
            ? font(600, 16, COLOR.ink)
            : font(400, 16, COLOR.text);
          return `<tr><td style="padding:10px 12px 10px 0;${style}">${escape(label)}${detail ? `<br><span style="${font(400, 14, COLOR.soft)}">${escape(detail)}</span>` : ''}</td><td align="right" style="padding:10px 0;white-space:nowrap;${style}">${escape(value)}</td></tr>`;
        })
        .join('')}</table>`;
    case 'fields':
      return block.fields
        .map(
          ({ label, value }) =>
            `<p style="margin:0 0 14px;word-break:break-word;${font(400, 16, COLOR.ink)}"><span style="${font(400, 14, COLOR.soft)}">${escape(label)}</span><br>${multiline(value)}</p>`,
        )
        .join('');
  }
};

export const renderHtml = ({ title, preview, photo, blocks }: EmailContent) => {
  const site = siteUrl();
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escape(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Raleway:wght@400;600&amp;display=swap" rel="stylesheet">
<!--[if mso]><style>*{font-family:Arial,sans-serif!important}</style><![endif]-->
<style>@media(max-width:600px){.outer{padding:0!important}.inner{padding-left:24px!important;padding-right:24px!important}}</style>
</head>
<body style="margin:0;padding:0;background:${COLOR.cream}">
${preview ? `<div style="display:none;max-height:0;overflow:hidden">${escape(preview)}</div>` : ''}
${TABLE} bgcolor="${COLOR.cream}"><tr><td class="outer" align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:600px">
<tr><td align="center" bgcolor="${COLOR.brand}" style="padding:22px 24px 18px"><a href="${escape(site)}"><img src="${escape(site)}/correo/logo.png" width="110" height="88" alt="${BRAND}" style="display:block;border:0;${font(600, 24, '#ffffff')}"></a></td></tr>
${photo ? `<tr><td><img src="${escape(site)}/correo/bolsos.jpg" width="600" alt="Dos bolsos de cuero ${BRAND}, uno verde y otro marrón" style="display:block;width:100%;height:auto;border:0"></td></tr>` : ''}
<tr><td class="inner" style="padding:40px 44px 36px"><h1 style="margin:0 0 20px;${font(600, 28, COLOR.ink)};line-height:1.25">${escape(title)}</h1>
${blocks.map(htmlBlock).join('\n')}</td></tr>
<tr><td class="inner" bgcolor="${COLOR.sand}" style="padding:24px 44px 28px;${font(400, 14, COLOR.soft)}"><strong style="font-weight:600;color:${COLOR.ink}">${BRAND}</strong><br>Bolsos de cuero artesanales<br>${anchor({ label: new URL(site).host, url: site })} &nbsp;·&nbsp; ${anchor({ label: CONTACT_EMAIL, url: `mailto:${CONTACT_EMAIL}` })}</td></tr>
</table></td></tr></table>
</body>
</html>`;
};
