import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { UtensilsCrossed } from "lucide-react";
import HomePage from "@/app/page";
import LoginPage from "@/app/login/page";
import { MetricCard } from "@/components/layout/MetricCard";
import { Sidebar } from "@/components/layout/Sidebar";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { EmptyState, ErrorState } from "@/components/ui/state-views";
import { FEATURE_COUNT, ROBOT_TOUR_STEPS } from "@/lib/tour-steps";

// Mock fetch for RestaurantContext health/profile/restaurants in jsdom
global.fetch = vi.fn(() =>
  Promise.resolve({
    ok: false,
    status: 401,
    json: () => Promise.resolve({ error: "Unauthorized" }),
  } as Response)
);

describe("TrayTrack Frontend Components & Pages", () => {
  it("renders smart kitchen homepage with sidebar, tagline, realistic kitchen, and 4 metric cards", () => {
    render(<HomePage />);
    expect(screen.getAllByText(/Tray/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Smarter Meals/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Total Meals/i)).toBeInTheDocument();
    expect(screen.getByText(/Food Waste Reduced/i)).toBeInTheDocument();
    expect(screen.getByText(/CO₂ Saved/i)).toBeInTheDocument();
    expect(screen.getByText(/Forecast Accuracy/i)).toBeInTheDocument();
  });

  it("renders slim sidebar with expected primary links", () => {
    render(<Sidebar />);
    expect(screen.getByText("Home")).toBeInTheDocument();
    expect(screen.getByText("Analytics")).toBeInTheDocument();
    expect(screen.getByText("Inventory")).toBeInTheDocument();
    expect(screen.getByText("Reports")).toBeInTheDocument();
    expect(screen.getByText("Settings")).toBeInTheDocument();
  });

  it("renders MetricCard with value and trend", () => {
    render(
      <MetricCard
        label="Total Meals"
        value="1,240"
        trend="+6%"
        trendDirection="up"
        icon={UtensilsCrossed}
      />
    );
    expect(screen.getByText("1,240")).toBeInTheDocument();
    expect(screen.getByText("+6%")).toBeInTheDocument();
  });

  it("defines a full-website tour: intro, overview, 14 features and outro", () => {
    expect(ROBOT_TOUR_STEPS).toHaveLength(17);
    expect(FEATURE_COUNT).toBe(14);
    expect(ROBOT_TOUR_STEPS[0].id).toBe("intro");
    expect(ROBOT_TOUR_STEPS[1].kind).toBe("overview");
    expect(ROBOT_TOUR_STEPS[2].route).toBe("/inventory");
    expect(ROBOT_TOUR_STEPS.filter((s) => s.kind === "feature")).toHaveLength(14);
    expect(ROBOT_TOUR_STEPS.some((s) => s.opensAiPanel)).toBe(true);
    expect(ROBOT_TOUR_STEPS[16].kind).toBe("outro");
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
