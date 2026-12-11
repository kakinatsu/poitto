// ルーターと画面の入口（coding-guide §2.5：wouter はこのファイルだけで使う）
import { useLocation } from "wouter";
import { RootScreen } from "./screens/root-screen";

export const App = () => {
  const [path, navigate] = useLocation();
  return (
    <RootScreen
      path={path}
      onNavigate={(to, replace) =>
        replace === true ? navigate(to, { replace: true }) : navigate(to)
      }
    />
  );
};
