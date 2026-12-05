// Workers の入口（coding-guide §2.1）。
// 依存の組み立てと HTTP・Cron の受け口は、段階 3（細い縦串）で作る。
// それまでは、どのリクエストにも 404 を返す。
export default {
  fetch(): Response {
    return new Response("Not Found", { status: 404 });
  },
} satisfies ExportedHandler;
