-- Catálogo de tipos documentais (RN003/RN004). Holerite e edital ficam desligados no MVP.
INSERT INTO "tipo_documental" ("codigo", "nome", "ativo", "versao_esquema") VALUES
  ('contrato',      'Contrato',            true,  '1.0'),
  ('bula',          'Bula de medicamento', true,  '1.0'),
  ('conta_consumo', 'Conta de consumo',    true,  '1.0'),
  ('holerite',      'Holerite',            false, '0.0'),
  ('edital',        'Edital',              false, '0.0')
ON CONFLICT ("codigo") DO NOTHING;
