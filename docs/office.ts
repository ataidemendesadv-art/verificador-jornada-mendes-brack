/**
 * Configuração institucional centralizada.
 * Edite apenas este arquivo para atualizar os dados do escritório em toda a
 * aplicação (cabeçalho, rodapé, relatório impresso e botão de WhatsApp).
 */
export const office = {
  officeName: 'Mendes & Brack',
  tagline: 'Advocacia Trabalhista',
  /** Registro da sociedade na OAB, ex.: "OAB/SP nº 00.000". */
  oab: '',
  /** Apenas dígitos, com DDI e DDD, ex.: "5513999999999". Vazio = o usuário escolhe o contato. */
  whatsappNumber: '',
  email: '',
  /** Destinatários do botão "Enviar relatório por e-mail". */
  reportEmails: ['ataide@mendesbrack.com.br', 'felipe@mendesbrack.com.br'],
  website: '',
  /** Ex.: "Santos/SP". */
  cityState: '',
} as const;

/**
 * Parâmetros previdenciários usados no regime de alta remuneração.
 * Confirme o teto do RGPS vigente na data de uso (valor atualizado anualmente por portaria).
 */
export const socialSecurity = {
  tetoRgps: 8475.55,
  multiploAltaRemuneracao: 2.5,
} as const;
