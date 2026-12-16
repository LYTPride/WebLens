import React from "react";
import ReactDOM from "react-dom/client";
import { AuthGate } from "./auth/AuthGate";
import { AuthProvider } from "./auth/AuthContext";
import { ThemeProvider } from "./theme/ThemeContext";
import "./theme/tokens.css";
import "./global.css";

const App = React.lazy(() => import("./pages/App").then(m => ({ default: m.App })));

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ThemeProvider>
      <AuthProvider>
        <AuthGate>
          <React.Suspense fallback="正在加载工作台…"><App /></React.Suspense>
        </AuthGate>
      </AuthProvider>
    </ThemeProvider>
  </React.StrictMode>,
);

