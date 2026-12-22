import React from "react";
import "./styles/app.css";
import { ThemeProvider } from "./theme/ThemeContext";
import { StudioApp } from "./app/StudioApp";

const App: React.FC = () => (
  <ThemeProvider>
    <StudioApp />
  </ThemeProvider>
);

export default App;
