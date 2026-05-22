import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App";
import RootRedirect from "./routes/RootRedirect";
import UserShell from "./routes/UserShell";
import Dashboard from "./routes/Dashboard";
import Sources from "./routes/Sources";
import Alerts from "./routes/Alerts";
import TickerDetail from "./routes/TickerDetail";
import Search from "./routes/Search";
import Admin from "./routes/Admin";
import Inbox from "./routes/Inbox";
import "./index.css";

const qc = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 10_000, refetchOnWindowFocus: false },
  },
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <Routes>
          <Route element={<App />}>
            <Route index element={<RootRedirect />} />
            <Route path="admin" element={<Admin />} />
            <Route path="u/:slug" element={<UserShell />}>
              <Route index element={<Dashboard />} />
              <Route path="ticker/:symbol" element={<TickerDetail />} />
              <Route path="sources" element={<Sources />} />
              <Route path="alerts" element={<Alerts />} />
              <Route path="inbox" element={<Inbox />} />
              <Route path="search" element={<Search />} />
            </Route>
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>
);
