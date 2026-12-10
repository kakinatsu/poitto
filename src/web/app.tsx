import { useLocation } from "wouter";
import { NotFoundScreen, RootScreen } from "./screens/root-screen";

export const App = () => {
  const [path, navigate] = useLocation();
  if (path !== "/" && path !== "/settings/categories") return <NotFoundScreen />;
  return (
    <RootScreen
      categoryRoute={path === "/settings/categories"}
      onCategoryRoute={() => navigate("/settings/categories")}
      onHome={() => navigate("/")}
    />
  );
};
