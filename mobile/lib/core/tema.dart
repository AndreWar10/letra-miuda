import 'package:flutter/material.dart';

import 'dominio.dart';

/// Identidade do protótipo: papel creme, tinta azul-marinho, marca-texto amarelo.
abstract final class Cores {
  static const papel = Color(0xFFFAF6EE);
  static const papelEscuro = Color(0xFFF1EAD9);
  static const tinta = Color(0xFF1E2747);
  static const tintaSuave = Color(0xFF4A5170);
  static const marca = Color(0xFFFFD84D);
  static const marcaSuave = Color(0xFFFFF3C2);
  static const importa = Color(0xFF1D4ED8);
  static const risco = Color(0xFFC2281F);
  static const ignorar = Color(0xFF6B7280);

  /// Cores fixas das camadas nos dois clientes (RNF007).
  static Color daCamada(Camada c) => switch (c) {
    Camada.importa => importa,
    Camada.risco => risco,
    Camada.podeIgnorar => ignorar,
  };

  static Color doTipo(String? t) => switch (t) {
    'contrato' => importa,
    'bula' => const Color(0xFF047857),
    'conta_consumo' => const Color(0xFFB45309),
    _ => ignorar,
  };
}

ThemeData temaLetraMiuda() {
  final base = ThemeData(
    useMaterial3: true,
    colorScheme: ColorScheme.fromSeed(seedColor: Cores.tinta, primary: Cores.tinta, surface: Cores.papel, secondary: Cores.marca),
    scaffoldBackgroundColor: Cores.papel,
  );
  final borda = OutlineInputBorder(
    borderRadius: BorderRadius.circular(12),
    borderSide: BorderSide(color: Cores.tinta.withValues(alpha: .15)),
  );
  return base.copyWith(
    appBarTheme: const AppBarTheme(backgroundColor: Cores.papel, foregroundColor: Cores.tinta, elevation: 0, scrolledUnderElevation: 0),
    textTheme: base.textTheme.apply(bodyColor: Cores.tinta, displayColor: Cores.tinta),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      border: borda,
      enabledBorder: borda,
      focusedBorder: borda.copyWith(borderSide: const BorderSide(color: Cores.tinta, width: 1.5)),
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: Cores.tinta,
        minimumSize: const Size.fromHeight(50),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: Cores.tinta,
        minimumSize: const Size.fromHeight(50),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
      ),
    ),
    cardTheme: CardThemeData(
      color: Colors.white,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: Cores.tinta.withValues(alpha: .08)),
      ),
    ),
  );
}
