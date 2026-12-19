# Storage Map

macOS / Linux のシステムストレージを読み取り専用で調べるデスクトップアプリです。Tauri 2、Rust、React、TypeScript で構成しています。

## 機能

- `/` から利用可能なファイルシステムをスキャン
- GUI のフォルダ選択ダイアログから、任意のディレクトリをスキャン
- ファイル内容を開かず、ファイルシステム上の割当容量を集計
- 進捗・経過時間の表示とスキャンのキャンセル
- 容量の大きいフォルダを一覧とツリーマップで表示し、階層を移動
- 読み取れない項目をスキップし、件数を表示
- Linux の仮想ファイルシステムと、macOS の重複データ・補助ボリュームを除外

管理者権限への昇格やファイルの変更・削除は行いません。権限のない場所は集計できません。詳細と操作方法は [使い方ガイド](docs/USAGE.md) を参照してください。

## 必要環境

- Rust stable（rustup 推奨）
- Node.js 20 以降と npm
- macOS: Xcode Command Line Tools
- Linux: Tauri 2 が必要とする WebKitGTK 4.1、Build Essentials、OpenSSL などの開発パッケージ

## 開発起動

初回のみ依存関係を取得します。

```sh
npm install
```

プロジェクトのルートで次を実行すると、フロントエンドの開発サーバーを起動してからデスクトップアプリを開きます。

```sh
npm run tauri:dev
```

フロントエンドだけをブラウザーで確認する場合は `npm run dev`、既にフロントエンドが起動している場合は `npm run tauri:run` を使えます。

フロントエンドの型チェックと本番用ビルドは `npm run build` で実行できます。

## Git

依存ロックファイル `package-lock.json` と `src-tauri/Cargo.lock` を追跡します。ビルド生成物・依存パッケージ・環境変数ファイルは `.gitignore` で除外しています。
