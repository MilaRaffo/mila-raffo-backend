import {
  contactNote,
  type EmailContent,
  parseEmail,
  renderHtml,
  renderText,
  serializeEmail,
} from './email-content';

const HOSTILE = '<img src=x onerror=alert(1)>"\'&';

describe('email content', () => {
  const content: EmailContent = {
    title: HOSTILE,
    preview: HOSTILE,
    blocks: [
      { type: 'text', strong: HOSTILE, text: HOSTILE },
      { type: 'note', text: HOSTILE, link: { label: HOSTILE, url: HOSTILE } },
      { type: 'button', label: HOSTILE, url: HOSTILE },
      { type: 'highlight', label: HOSTILE, value: HOSTILE },
      {
        type: 'rows',
        rows: [{ label: HOSTILE, detail: HOSTILE, value: HOSTILE }],
      },
      { type: 'fields', fields: [{ label: HOSTILE, value: HOSTILE }] },
    ],
  };

  it('escapes what people write in every block', () => {
    const html = renderHtml(content);
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain(HOSTILE);
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('survives the queue', () => {
    expect(parseEmail(serializeEmail(content))).toEqual(content);
  });

  it.each(['Hola Ana, recibimos tu solicitud', '{ no es json', '{"a":1}', ''])(
    'leaves plain emails queued before the design as they are (%s)',
    (body) => expect(parseEmail(body)).toBeNull(),
  );

  it('keeps line breaks and offers a readable text version', () => {
    const email: EmailContent = {
      title: 'Reclamación',
      blocks: [
        { type: 'fields', fields: [{ label: 'Detalle', value: 'Uno\nDos' }] },
      ],
    };
    expect(renderHtml(email)).toContain('Uno<br>Dos');
    expect(renderText(email)).toContain('Detalle: Uno\nDos');
  });

  it('names links in the text version without repeating addresses', () => {
    const url = 'https://milaraffo.com/recuperar-contrasena';
    const text = renderText({
      title: 'Cuenta',
      blocks: [
        { type: 'note', text: 'Si vence,', link: { label: 'pide otro', url } },
        { type: 'note', text: 'Copia', link: { label: url, url } },
        contactNote('Escríbenos a'),
      ],
    });
    expect(text).toContain(`Si vence, pide otro: ${url}`);
    expect(text).toContain(`Copia ${url}`);
    expect(text).toContain('Escríbenos a hola@milaraffo.com');
  });
});
