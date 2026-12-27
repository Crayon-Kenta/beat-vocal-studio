# Beat Vocal Studio

ビートメイカーのWebサイトに組み込む、**サーバー容量ゼロ（完全クライアント完結）**のブラウザ録音＆簡易ミックスWebアプリです。

## 主な機能（Phase 1 MVP）
- **AudioWorklet 生 PCM 録音（`MediaRecorder` 不使用）**：`echoCancellation` / `noiseSuppression` / `autoGainControl` をすべて OFF、モノラル固定で高音質・低遅延に収録。
- **テストビート内蔵 ＆ ローカル読込**：BPM 90 Boom-Bap / BPM 128 Dark Trap のテストビートを Web Audio API で動的生成（外部ファイル不要で即テスト可能）。ローカル音声ファイル読み込みにも対応。
- **自動＋手動レイテンシ補正**：`baseLatency + outputLatency` の自動左シフト補正に加え、`-200ms 〜 +200ms` の手動微調整スライダーを常設。
- **非破壊ボーカルエフェクト**：`Raw` / `Clean` / `90s Lo-Fi` プリセット＋ Amount スライダー。有料導線用の鍵付き Pro 項目モーダル搭載。
- **MP3（192 kbps）＆ WAV クライアント書き出し**：`OfflineAudioContext` でライブ再生と同一のFXチェーンを適用し、Web Worker 上で MP3（192 kbps）または 16-bit WAV を高速生成してローカル保存。
- **iOS Safari / Android Chrome 対策**：`navigator.audioSession` 切替、ユーザー操作同期での `AudioContext.resume()`、動的 `sampleRate` 統一、Wake Lock、SNSアプリ内ブラウザ警告バナー、初回有線イヤホン推奨ガイド。

## デプロイ（Vercel / Cloudflare Pages）
- **Framework Preset**: Vite
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- マイク権限 (`Permissions-Policy: microphone=(self)`) と Worklet ヘッダは `vercel.json` および `public/_headers` に設定済みです。

## ローカル開発
```bash
npm install
npm run dev
```

## CTA リンク先の変更
`src/config/ctaConfig.ts` の `CTA_CONFIG` を編集することで、スタジオ本録り予約・オンラインミックス相談・ビートライセンス購入のURLを差し替えられます。
