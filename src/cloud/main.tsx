import React from "react";
import { createRoot } from "react-dom/client";
import CloudApp from "./CloudApp";
import "../index.css";
import "./cloud.css";
createRoot(document.getElementById("cloud-root")!).render(<React.StrictMode><CloudApp /></React.StrictMode>);
