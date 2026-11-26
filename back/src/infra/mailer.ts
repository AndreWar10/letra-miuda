import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../config.js';

export interface Email {
  para: string;
  assunto: string;
  texto: string;
}

export interface Mailer {
  enviar(email: Email): Promise<void>;
}

/** Em dev, o e-mail vai para o log (com o link), sem servidor SMTP. */
export class MailerLog implements Mailer {
  public enviados: Email[] = [];
  constructor(private readonly log?: Pick<FastifyBaseLogger, 'info'>) {}
  async enviar(email: Email) {
    this.enviados.push(email);
    this.log?.info({ para: email.para, assunto: email.assunto, texto: email.texto }, 'e-mail (modo log)');
  }
}

export async function criarMailer(config: Config, log: FastifyBaseLogger): Promise<Mailer> {
  if (!config.SMTP_URL) return new MailerLog(log);
  const nodemailer = await import('nodemailer');
  const transport = nodemailer.default.createTransport(config.SMTP_URL);
  return {
    async enviar(email) {
      await transport.sendMail({ from: config.MAIL_FROM, to: email.para, subject: email.assunto, text: email.texto });
    },
  };
}
