export function checkEnvironment(): void {
  const required: Array<{ key: string; minLength: number }> = [
    { key: "SESSION_SECRET",  minLength: 64 },
    { key: "ENCRYPTION_KEY",  minLength: 32 },
    { key: "DATABASE_URL",    minLength: 10 },
  ];

  for (const { key, minLength } of required) {
    const val = process.env[key];
    if (!val || val.length < minLength) {
      throw new Error(
        `[startup] ${key} ausente ou muito curto (mínimo ${minLength} chars). ` +
        `Defina no .env antes de iniciar o servidor.`,
      );
    }
  }

  // Validar formato de FRONTEND_URL (deve ser URL válida, não string arbitrária)
  const frontendUrl = process.env.FRONTEND_URL;
  if (frontendUrl) {
    try {
      new URL(frontendUrl);
    } catch {
      throw new Error(
        `[startup] FRONTEND_URL inválida: "${frontendUrl}". ` +
        `Deve ser uma URL completa (ex: https://escola.df.gov.br).`,
      );
    }
  }
}
