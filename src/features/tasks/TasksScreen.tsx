import { Navigate, Route, Routes } from "react-router-dom";
import { TasksMainPage } from "./pages/TasksMainPage";
import { TasksCategoriesPage } from "./pages/TasksCategoriesPage";
import { TasksCategoryDetailPage } from "./pages/TasksCategoryDetailPage";
import { TasksProjectsPage } from "@/features/projects/TasksProjectsPage";
import { TasksProjectDetailPage } from "@/features/projects/TasksProjectDetailPage";

export default function TasksScreen() {
  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden">
      <Routes>
        <Route index element={<TasksMainPage />} />
        <Route path="categories" element={<TasksCategoriesPage />} />
        <Route
          path="categories/:categorySlug"
          element={<TasksCategoryDetailPage />}
        />
        <Route path="projects" element={<TasksProjectsPage />} />
        <Route path="projects/:projectId" element={<TasksProjectDetailPage />} />
        <Route path="*" element={<Navigate to="/tasks" replace />} />
      </Routes>
    </div>
  );
}
