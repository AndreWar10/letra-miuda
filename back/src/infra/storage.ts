import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Config } from '../config.js';

/** Armazenamento de objetos (arquivos originais e imagens das páginas). */
export interface Storage {
  salvar(chave: string, dados: Buffer, contentType: string): Promise<void>;
  ler(chave: string): Promise<Buffer>;
  /** Remove todos os objetos sob o prefixo (exclusão garantida — RN005/RNF004). */
  removerPrefixo(prefixo: string): Promise<void>;
}

const chaveSegura = (chave: string) => {
  if (chave.includes('..') || path.isAbsolute(chave)) throw new Error('Chave de storage inválida');
  return chave;
};

export class StorageLocal implements Storage {
  constructor(private readonly raiz: string) {}

  async salvar(chave: string, dados: Buffer) {
    const destino = path.join(this.raiz, chaveSegura(chave));
    await mkdir(path.dirname(destino), { recursive: true });
    await writeFile(destino, dados);
  }

  ler(chave: string) {
    return readFile(path.join(this.raiz, chaveSegura(chave)));
  }

  async removerPrefixo(prefixo: string) {
    await rm(path.join(this.raiz, chaveSegura(prefixo)), { recursive: true, force: true });
  }
}

export class StorageS3 implements Storage {
  private constructor(
    private readonly s3: import('@aws-sdk/client-s3').S3Client,
    private readonly mod: typeof import('@aws-sdk/client-s3'),
    private readonly bucket: string,
  ) {}

  static async criar(config: Config): Promise<StorageS3> {
    const mod = await import('@aws-sdk/client-s3');
    const s3 = new mod.S3Client({
      region: config.S3_REGION,
      endpoint: config.S3_ENDPOINT,
      forcePathStyle: true,
      credentials:
        config.S3_ACCESS_KEY && config.S3_SECRET_KEY
          ? { accessKeyId: config.S3_ACCESS_KEY, secretAccessKey: config.S3_SECRET_KEY }
          : undefined,
    });
    try {
      await s3.send(new mod.HeadBucketCommand({ Bucket: config.S3_BUCKET }));
    } catch {
      await s3.send(new mod.CreateBucketCommand({ Bucket: config.S3_BUCKET }));
    }
    return new StorageS3(s3, mod, config.S3_BUCKET);
  }

  async salvar(chave: string, dados: Buffer, contentType: string) {
    await this.s3.send(
      new this.mod.PutObjectCommand({ Bucket: this.bucket, Key: chaveSegura(chave), Body: dados, ContentType: contentType }),
    );
  }

  async ler(chave: string) {
    const r = await this.s3.send(new this.mod.GetObjectCommand({ Bucket: this.bucket, Key: chaveSegura(chave) }));
    return Buffer.from(await r.Body!.transformToByteArray());
  }

  async removerPrefixo(prefixo: string) {
    let token: string | undefined;
    do {
      const lista = await this.s3.send(
        new this.mod.ListObjectsV2Command({ Bucket: this.bucket, Prefix: chaveSegura(prefixo), ContinuationToken: token }),
      );
      const objetos = (lista.Contents ?? []).map((o) => ({ Key: o.Key! }));
      if (objetos.length) {
        await this.s3.send(new this.mod.DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: objetos } }));
      }
      token = lista.IsTruncated ? lista.NextContinuationToken : undefined;
    } while (token);
  }
}

export async function criarStorage(config: Config): Promise<Storage> {
  return config.STORAGE_DRIVER === 's3' ? StorageS3.criar(config) : new StorageLocal(config.LOCAL_STORAGE_DIR);
}

export const prefixoDocumento = (usuarioId: string, documentoId: string) => `usuarios/${usuarioId}/documentos/${documentoId}/`;
export const prefixoUsuario = (usuarioId: string) => `usuarios/${usuarioId}/`;
