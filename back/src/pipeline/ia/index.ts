import type { Config } from '../../config.js';
import { ProvedorGemini } from './gemini.js';
import { ProvedorHeuristico } from './heuristico.js';
import type { ProvedorIa } from './tipos.js';

export * from './tipos.js';

export function criarProvedorIa(config: Config): ProvedorIa {
  const usarGemini = config.AI_PROVIDER === 'gemini' || (config.AI_PROVIDER === 'auto' && !!config.GEMINI_API_KEY);
  if (usarGemini) {
    if (!config.GEMINI_API_KEY) throw new Error('AI_PROVIDER=gemini exige GEMINI_API_KEY.');
    return new ProvedorGemini(config.GEMINI_API_KEY, config.GEMINI_MODEL);
  }
  return new ProvedorHeuristico();
}
