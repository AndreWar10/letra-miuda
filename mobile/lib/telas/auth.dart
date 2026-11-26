import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/tema.dart';
import '../estado.dart';
import 'comum.dart';

class _Moldura extends StatelessWidget {
  const _Moldura({required this.children});
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
          ),
        ),
      ),
    ),
  );
}

const _subtitulo = Text(
  'Entenda o papel antes de assinar, pagar ou tomar.',
  textAlign: TextAlign.center,
  style: TextStyle(color: Cores.tintaSuave),
);

/// Fig. 4a — entrada. A mesma conta vale no site e no aplicativo (RN008).
class TelaEntrar extends ConsumerStatefulWidget {
  const TelaEntrar({super.key});
  @override
  ConsumerState<TelaEntrar> createState() => _TelaEntrarState();
}

class _TelaEntrarState extends ConsumerState<TelaEntrar> {
  final _email = TextEditingController();
  final _senha = TextEditingController();
  bool _enviando = false;
  String? _erro;

  Future<void> _entrar() async {
    setState(() {
      _enviando = true;
      _erro = null;
    });
    try {
      await ref.read(authProvider.notifier).entrar(_email.text.trim(), _senha.text);
    } catch (e) {
      setState(() => _erro = mensagemErro(e));
    } finally {
      if (mounted) setState(() => _enviando = false);
    }
  }

  @override
  Widget build(BuildContext context) => _Moldura(
    children: [
      const SizedBox(height: 40),
      const Center(child: Logo(tamanho: 36)),
      const SizedBox(height: 8),
      _subtitulo,
      const SizedBox(height: 40),
      if (_erro != null) ...[CaixaAviso(erro: true, child: Text(_erro!)), const SizedBox(height: 16)],
      const Text('E-mail', style: TextStyle(fontWeight: FontWeight.w600)),
      const SizedBox(height: 6),
      TextField(
        controller: _email,
        keyboardType: TextInputType.emailAddress,
        autofillHints: const [AutofillHints.email],
        decoration: const InputDecoration(hintText: 'voce@email.com'),
      ),
      const SizedBox(height: 16),
      const Text('Senha', style: TextStyle(fontWeight: FontWeight.w600)),
      const SizedBox(height: 6),
      TextField(controller: _senha, obscureText: true, autofillHints: const [AutofillHints.password], onSubmitted: (_) => _entrar()),
      Align(
        alignment: Alignment.centerRight,
        child: TextButton(onPressed: () => context.push('/esqueci-senha'), child: const Text('Esqueci minha senha')),
      ),
      const SizedBox(height: 8),
      FilledButton(onPressed: _enviando ? null : _entrar, child: Text(_enviando ? 'Entrando…' : 'Entrar')),
      const SizedBox(height: 8),
      TextButton(onPressed: () => context.push('/cadastro'), child: const Text('Criar conta')),
      const SizedBox(height: 24),
      const Text(
        'A mesma conta vale no site e no aplicativo.',
        textAlign: TextAlign.center,
        style: TextStyle(fontSize: 12, color: Cores.tintaSuave),
      ),
    ],
  );
}

/// UC001 — cadastro com aceite da política e do aviso de limite profissional.
class TelaCadastro extends ConsumerStatefulWidget {
  const TelaCadastro({super.key});
  @override
  ConsumerState<TelaCadastro> createState() => _TelaCadastroState();
}

class _TelaCadastroState extends ConsumerState<TelaCadastro> {
  final _nome = TextEditingController();
  final _email = TextEditingController();
  final _senha = TextEditingController();
  bool _aceite = false;
  bool _enviando = false;
  String? _erro;

  Future<void> _cadastrar() async {
    setState(() {
      _enviando = true;
      _erro = null;
    });
    try {
      await ref.read(authProvider.notifier).cadastrar(_nome.text.trim(), _email.text.trim(), _senha.text);
    } catch (e) {
      setState(() => _erro = mensagemErro(e));
    } finally {
      if (mounted) setState(() => _enviando = false);
    }
  }

  @override
  Widget build(BuildContext context) => _Moldura(
    children: [
      const Center(child: Logo()),
      const SizedBox(height: 24),
      const Text('Criar conta', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
      const SizedBox(height: 16),
      if (_erro != null) ...[CaixaAviso(erro: true, child: Text(_erro!)), const SizedBox(height: 12)],
      TextField(
        controller: _nome,
        decoration: const InputDecoration(labelText: 'Nome'),
        autofillHints: const [AutofillHints.name],
      ),
      const SizedBox(height: 12),
      TextField(
        controller: _email,
        decoration: const InputDecoration(labelText: 'E-mail'),
        keyboardType: TextInputType.emailAddress,
      ),
      const SizedBox(height: 12),
      TextField(
        controller: _senha,
        decoration: const InputDecoration(labelText: 'Senha', helperText: 'Pelo menos 8 caracteres, com letras e números.'),
        obscureText: true,
      ),
      const SizedBox(height: 16),
      const CaixaAviso(
        child: Text(
          'Seus documentos são usados só para gerar a sua leitura e ficam no seu histórico até você excluir. Não usamos seus documentos para treinar modelos. '
          'A leitura é um apoio e não substitui advogado, médico, farmacêutico ou contador.',
        ),
      ),
      CheckboxListTile(
        value: _aceite,
        onChanged: (v) => setState(() => _aceite = v ?? false),
        contentPadding: EdgeInsets.zero,
        controlAffinity: ListTileControlAffinity.leading,
        title: const Text('Li e aceito a política de privacidade e o aviso de limite profissional.', style: TextStyle(fontSize: 14)),
      ),
      const SizedBox(height: 8),
      FilledButton(onPressed: _aceite && !_enviando ? _cadastrar : null, child: Text(_enviando ? 'Criando…' : 'Criar conta')),
      TextButton(onPressed: () => context.pop(), child: const Text('Já tenho conta')),
    ],
  );
}

class TelaEsqueciSenha extends ConsumerStatefulWidget {
  const TelaEsqueciSenha({super.key});
  @override
  ConsumerState<TelaEsqueciSenha> createState() => _TelaEsqueciSenhaState();
}

class _TelaEsqueciSenhaState extends ConsumerState<TelaEsqueciSenha> {
  final _email = TextEditingController();
  bool _enviado = false;

  @override
  Widget build(BuildContext context) => _Moldura(
    children: [
      const Text('Recuperar senha', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
      const SizedBox(height: 16),
      if (_enviado)
        const CaixaAviso(child: Text('Se houver uma conta com esse e-mail, enviamos um link para criar uma nova senha. O link vale por 1 hora.'))
      else ...[
        TextField(
          controller: _email,
          decoration: const InputDecoration(labelText: 'E-mail da conta'),
          keyboardType: TextInputType.emailAddress,
        ),
        const SizedBox(height: 16),
        FilledButton(
          onPressed: () async {
            try {
              await ref.read(apiProvider).esqueciSenha(_email.text.trim());
              setState(() => _enviado = true);
            } catch (e) {
              if (context.mounted) mostrarErro(context, e);
            }
          },
          child: const Text('Enviar link'),
        ),
      ],
      TextButton(onPressed: () => context.pop(), child: const Text('Voltar')),
    ],
  );
}
