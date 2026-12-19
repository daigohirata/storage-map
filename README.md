# Storage Map

macOS / Linux 向けの読み取り専用ストレージ可視化アプリ。Tauri 2、Rust、React、TypeScript で構成します。

## 現在の初期実装

- `/` からファイルシステムを読み取り専用で走査
- ファイル内容を開かず、Unix の割当ブロック数から使用容量を集計
- 進捗通知、停止、トップレベルフォルダの容量表示
- Linux の `/proc`、`/sys`、`/dev`、`/run` と、macOS の重複データ・補助ボリュームを除外
- 読めない項目はスキップして件数を表示

macOS のプライバシー保護領域ではフルディスクアクセスが必要なことがあります。OS の許可がない領域は読み取れません。Linux でもユーザー権限で読めない領域はスキップします。管理者権限には昇格しません。

## 開発

必要環境: Rust stable、Node.js、macOS の Xcode Command Line Tools、Linux の Tauri WebKitGTK 開発パッケージ。

```sh
npm install
npm run tauri dev
```

初回の `npm install` で生成される `package-lock.json` と、Cargo が生成する `src-tauri/Cargo.lock` は依存更新時に確認してコミットします。

## Git 運用

初期ブランチは `main`。生成物・ビルド出力・環境変数ファイルは追跡しません。作業は短い説明的なコミットに分けます。
