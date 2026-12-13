import React from "react";
import ReactDOM from "react-dom/client";
import CustomerTableOrderView from "../components/CustomerTableOrderView";
import "../index.css";

ReactDOM.createRoot(document.getElementById("customer-root")!).render(
  <React.StrictMode>
    <CustomerTableOrderView />
  </React.StrictMode>
);
