/**
 * 外部導線（CTA）リンク・文言の設定ファイル。
 * 実際のビートメイカーサイト・予約フォーム・ストアURLへ差し替えて運用します。
 */
export interface CtaConfig {
  brandName: string;
  studioBookingUrl: string;
  onlineMixUrl: string;
  beatLicenseUrl: string;
  contactLabel: string;
}

export const CTA_CONFIG: CtaConfig = {
  brandName: 'BEAT VOCAL STUDIO',
  studioBookingUrl: 'https://example.com/studio-booking',
  onlineMixUrl: 'https://example.com/online-mix',
  beatLicenseUrl: 'https://example.com/beat-license',
  contactLabel: 'エンジニア・ビートメイカーに相談する',
};

export interface LockedProFeature {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  ctaUrlKey: 'onlineMixUrl' | 'studioBookingUrl' | 'beatLicenseUrl';
  ctaButtonLabel: string;
}

export const LOCKED_PRO_FEATURES: LockedProFeature[] = [
  {
    id: 'pro-autotune',
    name: 'Pro Auto-Tune / Pitch Correction',
    subtitle: 'ピッチ補正・ケロケロボイス対応',
    description:
      'プロのエンジニアが楽曲のキーに合わせて自然〜ハードなピッチ補正を手作業で施します。',
    ctaUrlKey: 'onlineMixUrl',
    ctaButtonLabel: 'オンラインミックスを相談する',
  },
  {
    id: 'trackout-stem-mixing',
    name: 'Trackout Stem Mixing',
    subtitle: 'パラデータ別・本格バランス調整',
    description:
      'ビートの各楽器（Kick / Bass / Melody等）とボーカルを干渉なく分離・融合させ、商業クオリティの音圧に仕上げます。',
    ctaUrlKey: 'onlineMixUrl',
    ctaButtonLabel: 'ステムミックスの詳細を見る',
  },
  {
    id: 'streaming-mastering',
    name: 'Streaming Mastering',
    subtitle: 'Spotify / Apple Music 配信基準マスタリング',
    description:
      '配信プラットフォームのラウドネス基準に最適化し、スマホスピーカーからクラブまで映える音圧に整えます。',
    ctaUrlKey: 'studioBookingUrl',
    ctaButtonLabel: '本録り・マスタリングを相談する',
  },
];
