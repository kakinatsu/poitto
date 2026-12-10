// 読み込み中と、続けられないときの表示
import { Button, Card, ErrorText, Page } from "./parts";

export const LoadingView = () => (
  <Page>
    <p role="status" className="text-muted">
      読み込んでいます…
    </p>
  </Page>
);

export const UnavailableView = ({
  message,
  onRetry,
}: {
  readonly message: string;
  readonly onRetry: () => void;
}) => (
  <Page>
    <Card>
      <ErrorText message={message} />
      <span className="flex">
        <Button onClick={onRetry}>もう一度読み込む</Button>
      </span>
    </Card>
  </Page>
);

export const NotFoundView = () => (
  <Page>
    <h1>ページが見つかりません</h1>
    <a href="/">ホームに戻る</a>
  </Page>
);
