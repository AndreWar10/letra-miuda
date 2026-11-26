import { carregarConfig } from '../config.js';
import { conectar, migrar } from './client.js';

const config = carregarConfig();
const conexao = await conectar(config);
await migrar(config, conexao);
await conexao.fechar();
console.log('Migrations aplicadas.');
