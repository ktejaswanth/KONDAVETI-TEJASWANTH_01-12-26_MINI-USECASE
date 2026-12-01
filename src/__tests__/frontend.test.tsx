import * as React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import LandingPage from "@/app/page";
import LoginPage from "@/app/login/page";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { EmptyState, ErrorState } from "@/components/ui/state-views";

describe("TrayTrack Frontend Components & Pages", () => {
  it("renders landing page brand, modules, and interactive estimator", () => {
    render(<LandingPage />);
    expect(screen.getAllByText(/TrayTrack/i).length).toBeGreaterThan(0);
    expect(
      screen.getByText(/Know what was wasted, why it happened, and what to prep tomorrow/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Interactive Waste Scenario Estimator/i)).toBeInTheDocument();
  });

  it("renders login form with email, password, and recovery link", () => {
    render(<LoginPage />);
    expect(screen.getByText(/Sign in to your kitchen/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/chef@restaurant.com/i)).toBeInTheDocument();
    expect(screen.getByText(/Forgot password\?/i)).toBeInTheDocument();
  });

  it("filters rows inside TanStack DataTable", () => {
    interface Row {
      dish: string;
      kg: number;
    }
    const cols: DataTableColumn<Row>[] = [
      { accessorKey: "dish", header: "Dish" },
      { accessorKey: "kg", header: "Waste (kg)" },
    ];
    const data: Row[] = [
      { dish: "Chicken Biryani", kg: 4.2 },
      { dish: "Veg Salad", kg: 1.1 },
    ];

    render(<DataTable columns={cols} data={data} searchPlaceholder="Filter dishes" />);
    expect(screen.getByText("Chicken Biryani")).toBeInTheDocument();
    expect(screen.getByText("Veg Salad")).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText("Filter dishes");
    fireEvent.change(searchInput, { target: { value: "Biryani" } });

    expect(screen.getByText("Chicken Biryani")).toBeInTheDocument();
    expect(screen.queryByText("Veg Salad")).not.toBeInTheDocument();
  });

  it("renders honest EmptyState and ErrorState views", () => {
    render(
      <>
        <EmptyState title="No waste records" description="Log your first entry." />
        <ErrorState message="Connection timed out" />
      </>
    );
    expect(screen.getByText("No waste records")).toBeInTheDocument();
    expect(screen.getByText("Connection timed out")).toBeInTheDocument();
  });
});
