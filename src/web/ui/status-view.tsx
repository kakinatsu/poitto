// 読み込み中と、続けられないときの表示（ui-design §5.1・§5.2 パターン 5）
import { Button, Card, ErrorText, Heading, Page } from "./parts";

export const LoadingView = ({ message = "読み込んでいます…" }: { readonly message?: string }) => (
  <Page>
    <p role="status" className="text-muted text-sm">
      {message}
    </p>
  </Page>
);

export const UnavailableView = ({
  message,
  onRetry,
  title,
  actionLabel = "もう一度読み込む",
}: {
  readonly message: string;
  readonly onRetry: () => void;
  readonly title?: string;
  readonly actionLabel?: string;
}) => (
  <Page>
    <Card>
      {title === undefined ? null : <Heading>{title}</Heading>}
      <ErrorText message={message} />
      <span className="flex">
        <Button onClick={onRetry}>{actionLabel}</Button>
      </span>
    </Card>
  </Page>
);
