import React, { useState } from "react";
import {
  LayoutDashboard,
  Briefcase,
  FileText,
  BarChart3,
  Plus,
  Edit3,
  Trash2,
  CheckCircle2,
  Clock,
  XCircle,
  DollarSign,
  Star,
  User,
  Search,
  Filter,
  Check,
  X,
  ArrowRight,
  TrendingUp,
  Award,
  Layers,
  Power
} from "lucide-react";
import Navbar from "../components/Navbar";

export type UserMode = "worker" | "customer";
export type TabType = "requests" | "services" | "applications" | "stats";
export type RequestStatus = "Pending" | "Accepted" | "Completed" | "Cancelled";

export interface ServiceItem {
  id: string;
  title: string;
  category: string;
  price: number;
  pricingType: "hourly" | "fixed";
  description: string;
  isActive: boolean;
  ordersCount: number;
  rating: number;
}

export interface RequestItem {
  id: string;
  serviceTitle: string;
  clientName: string;
  workerName: string;
  amount: number;
  status: RequestStatus;
  date: string;
  details: string;
}

export interface ApplicationItem {
  id: string;
  jobTitle: string;
  applicantName: string;
  proposedRate: number;
  status: "Pending" | "Shortlisted" | "Accepted" | "Rejected";
  appliedDate: string;
  coverNote: string;
}

const INITIAL_SERVICES: ServiceItem[] = [
  {
    id: "srv-1",
    title: "Full Stack Web Development & Bug Fixes",
    category: "Programming",
    price: 35,
    pricingType: "hourly",
    description: "Expert React, Node.js, and TypeScript development for student projects or startups.",
    isActive: true,
    ordersCount: 14,
    rating: 4.9,
  },
  {
    id: "srv-2",
    title: "Calculus & Linear Algebra Tutoring",
    category: "Academics",
    price: 25,
    pricingType: "hourly",
    description: "1-on-1 tutoring sessions tailored for university STEM courses with exam prep materials.",
    isActive: true,
    ordersCount: 22,
    rating: 5.0,
  },
  {
    id: "srv-3",
    title: "UI/UX Figma Design & Prototyping",
    category: "Design",
    price: 150,
    pricingType: "fixed",
    description: "High-fidelity mockups, responsive UI components, and interactive prototypes.",
    isActive: false,
    ordersCount: 8,
    rating: 4.8,
  },
];

const INITIAL_REQUESTS: RequestItem[] = [
  {
    id: "req-101",
    serviceTitle: "Full Stack Web Development & Bug Fixes",
    clientName: "Alex Rivera",
    workerName: "You",
    amount: 140,
    status: "Pending",
    date: "2026-09-01",
    details: "Need help debugging API authentication flow and state hydration in Next.js.",
  },
  {
    id: "req-102",
    serviceTitle: "Calculus & Linear Algebra Tutoring",
    clientName: "Jordan Smith",
    workerName: "You",
    amount: 50,
    status: "Accepted",
    date: "2026-08-29",
    details: "2-hour session focusing on Eigenvalues and Diagonalization exam review.",
  },
  {
    id: "req-103",
    serviceTitle: "Python Data Analysis Script",
    clientName: "You",
    workerName: "Marcus Chen",
    amount: 80,
    status: "Completed",
    date: "2026-08-25",
    details: "Clean CSV datasets and generate visualization graphs using Pandas & Matplotlib.",
  },
  {
    id: "req-104",
    serviceTitle: "Essay Proofreading & Formatting",
    clientName: "You",
    workerName: "Emily Watson",
    amount: 30,
    status: "Pending",
    date: "2026-09-02",
    details: "APA citation formatting and grammar check for 10-page research paper.",
  },
];

const INITIAL_APPLICATIONS: ApplicationItem[] = [
  {
    id: "app-1",
    jobTitle: "Mobile App Wireframe Design",
    applicantName: "You",
    proposedRate: 200,
    status: "Pending",
    appliedDate: "2026-08-31",
    coverNote: "I have 3 years of experience in mobile UI design and can deliver within 3 days.",
  },
  {
    id: "app-2",
    jobTitle: "Database Optimization Specialist",
    applicantName: "David Miller",
    proposedRate: 40,
    status: "Shortlisted",
    appliedDate: "2026-08-30",
    coverNote: "Experienced Postgres DBA ready to index and tune your slow queries.",
  },
  {
    id: "app-3",
    jobTitle: "Chemistry Lab Report Review",
    applicantName: "You",
    proposedRate: 35,
    status: "Accepted",
    appliedDate: "2026-08-20",
    coverNote: "Senior Organic Chemistry major with publication background.",
  },
];

export const Dashboard: React.FC = () => {
  const [userMode, setUserMode] = useState<UserMode>("worker");
  const [activeTab, setActiveTab] = useState<TabType>("requests");
  const [requestStatusFilter, setRequestStatusFilter] = useState<string>("All");

  // State collections
  const [services, setServices] = useState<ServiceItem[]>(INITIAL_SERVICES);
  const [requests, setRequests] = useState<RequestItem[]>(INITIAL_REQUESTS);
  const [applications, setApplications] = useState<ApplicationItem[]>(INITIAL_APPLICATIONS);

  // Service Modal State
  const [isServiceModalOpen, setIsServiceModalOpen] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [serviceFormData, setServiceFormData] = useState({
    title: "",
    category: "Programming",
    price: 30,
    pricingType: "hourly" as "hourly" | "fixed",
    description: "",
  });

  // Handlers
  const handleToggleServiceActive = (id: string) => {
    setServices((prev) =>
      prev.map((s) => (s.id === id ? { ...s, isActive: !s.isActive } : s))
    );
  };

  const handleUpdateRequestStatus = (id: string, newStatus: RequestStatus) => {
    setRequests((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: newStatus } : r))
    );
  };

  const handleOpenCreateService = () => {
    setEditingServiceId(null);
    setServiceFormData({
      title: "",
      category: "Programming",
      price: 30,
      pricingType: "hourly",
      description: "",
    });
    setIsServiceModalOpen(true);
  };

  const handleOpenEditService = (service: ServiceItem) => {
    setEditingServiceId(service.id);
    setServiceFormData({
      title: service.title,
      category: "category" in service ? service.category : "General",
      price: service.price,
      pricingType: service.pricingType,
      description: service.description,
    });
    setIsServiceModalOpen(true);
  };

  const handleSaveService = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingServiceId) {
      setServices((prev) =>
        prev.map((s) =>
          s.id === editingServiceId
            ? { ...s, ...serviceFormData }
            : s
        )
      );
    } else {
      const newService: ServiceItem = {
        id: `srv-${Date.now()}`,
        ...serviceFormData,
        isActive: true,
        ordersCount: 0,
        rating: 5.0,
      };
      setServices((prev) => [newService, ...prev]);
    }
    setIsServiceModalOpen(false);
  };

  const handleDeleteService = (id: string) => {
    setServices((prev) => prev.filter((s) => s.id !== id));
  };

  // Filtered requests according to User Mode and Status Filter
  const filteredRequests = requests.filter((req) => {
    const matchesMode =
      userMode === "worker" ? req.workerName === "You" : req.clientName === "You";
    const matchesStatus =
      requestStatusFilter === "All" || req.status === requestStatusFilter;
    return matchesMode && matchesStatus;
  });

  // Calculate statistics
  const totalEarnings = requests
    .filter((r) => r.workerName === "You" && r.status === "Completed")
    .reduce((acc, curr) => acc + curr.amount, 0);

  const totalSpent = requests
    .filter((r) => r.clientName === "You" && r.status === "Completed")
    .reduce((acc, curr) => acc + curr.amount, 0);

  const activeRequestsCount = requests.filter(
    (r) =>
      (userMode === "worker" ? r.workerName === "You" : r.clientName === "You") &&
      (r.status === "Pending" || r.status === "Accepted")
  ).length;

  const completedJobsCount = requests.filter(
    (r) =>
      (userMode === "worker" ? r.workerName === "You" : r.clientName === "You") &&
      r.status === "Completed"
  ).length;

  const activeServicesCount = services.filter((s) => s.isActive).length;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800">
      <Navbar />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header with Title & Mode Switcher */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between mb-8 gap-4 bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
            <p className="text-sm text-gray-500 mt-1">
              Manage your services, client requests, applications, and performance.
            </p>
          </div>

          {/* Mode Switcher Toggle */}
          <div className="flex items-center bg-gray-100 p-1 rounded-xl self-start md:self-auto border border-gray-200">
            <button
              onClick={() => setUserMode("worker")}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-all ${
                userMode === "worker"
                  ? "bg-purple-600 text-white shadow-sm"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <Briefcase size={16} />
              Worker Mode
            </button>
            <button
              onClick={() => setUserMode("customer")}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-all ${
                userMode === "customer"
                  ? "bg-purple-600 text-white shadow-sm"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <User size={16} />
              Customer Mode
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="border-b border-gray-200 mb-8">
          <nav className="flex space-x-8 overflow-x-auto pb-px" aria-label="Tabs">
            <button
              onClick={() => setActiveTab("requests")}
              className={`flex items-center gap-2 py-4 px-1 border-b-2 font-medium text-sm whitespace-nowrap transition-colors ${
                activeTab === "requests"
                  ? "border-purple-600 text-purple-600"
                  : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
              }`}
            >
              <FileText size={18} />
              My Requests
              <span className="ml-1.5 rounded-full bg-purple-100 text-purple-700 px-2 py-0.5 text-xs font-semibold">
                {requests.filter((r) =>
                  userMode === "worker" ? r.workerName === "You" : r.clientName === "You"
                ).length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab("services")}
              className={`flex items-center gap-2 py-4 px-1 border-b-2 font-medium text-sm whitespace-nowrap transition-colors ${
                activeTab === "services"
                  ? "border-purple-600 text-purple-600"
                  : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
              }`}
            >
              <Briefcase size={18} />
              My Services
              {userMode === "worker" && (
                <span className="ml-1.5 rounded-full bg-gray-100 text-gray-700 px-2 py-0.5 text-xs font-semibold">
                  {services.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab("applications")}
              className={`flex items-center gap-2 py-4 px-1 border-b-2 font-medium text-sm whitespace-nowrap transition-colors ${
                activeTab === "applications"
                  ? "border-purple-600 text-purple-600"
                  : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
              }`}
            >
              <Layers size={18} />
              Applications
              <span className="ml-1.5 rounded-full bg-gray-100 text-gray-700 px-2 py-0.5 text-xs font-semibold">
                {applications.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab("stats")}
              className={`flex items-center gap-2 py-4 px-1 border-b-2 font-medium text-sm whitespace-nowrap transition-colors ${
                activeTab === "stats"
                  ? "border-purple-600 text-purple-600"
                  : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
              }`}
            >
              <BarChart3 size={18} />
              Stats
            </button>
          </nav>
        </div>

        {/* TAB 1: MY REQUESTS */}
        {activeTab === "requests" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  {userMode === "worker" ? "Requests Received" : "Requests Sent"}
                </h2>
                <p className="text-xs text-gray-500">
                  {userMode === "worker"
                    ? "Orders requested by clients for your services."
                    : "Service requests you have placed with other workers."}
                </p>
              </div>

              {/* Filter Pills */}
              <div className="flex items-center gap-2 overflow-x-auto">
                <Filter size={14} className="text-gray-400 shrink-0" />
                {["All", "Pending", "Accepted", "Completed"].map((status) => (
                  <button
                    key={status}
                    onClick={() => setRequestStatusFilter(status)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      requestStatusFilter === status
                        ? "bg-purple-100 text-purple-700 font-semibold"
                        : "bg-white text-gray-600 border border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            {filteredRequests.length === 0 ? (
              <div className="bg-white rounded-2xl p-12 text-center border border-gray-200">
                <Clock className="mx-auto h-12 w-12 text-gray-300" />
                <h3 className="mt-2 text-sm font-semibold text-gray-900">No requests found</h3>
                <p className="mt-1 text-sm text-gray-500">
                  There are no requests matching the current status filter.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {filteredRequests.map((req) => (
                  <div
                    key={req.id}
                    className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${
                            req.status === "Pending"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : req.status === "Accepted"
                              ? "bg-blue-50 text-blue-700 border border-blue-200"
                              : req.status === "Completed"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          {req.status === "Pending" && <Clock size={12} />}
                          {req.status === "Accepted" && <Check size={12} />}
                          {req.status === "Completed" && <CheckCircle2 size={12} />}
                          {req.status}
                        </span>

                        <span className="text-xs text-gray-400">{req.date}</span>
                      </div>

                      <h3 className="font-semibold text-gray-900 text-base mb-1">
                        {req.serviceTitle}
                      </h3>

                      <p className="text-sm text-gray-500 line-clamp-2 mb-4">
                        {req.details}
                      </p>

                      <div className="flex items-center justify-between text-xs text-gray-500 pt-3 border-t border-gray-100 mb-4">
                        <span>
                          {userMode === "worker"
                            ? `Client: ${req.clientName}`
                            : `Worker: ${req.workerName}`}
                        </span>
                        <span className="text-sm font-bold text-gray-900">
                          ${req.amount}
                        </span>
                      </div>
                    </div>

                    {/* Action buttons based on status & mode */}
                    <div className="flex items-center gap-2 pt-2">
                      {userMode === "worker" && req.status === "Pending" && (
                        <>
                          <button
                            onClick={() => handleUpdateRequestStatus(req.id, "Accepted")}
                            className="flex-1 bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold py-2 px-3 rounded-lg transition-colors flex items-center justify-center gap-1"
                          >
                            <Check size={14} /> Accept
                          </button>
                          <button
                            onClick={() => handleUpdateRequestStatus(req.id, "Cancelled")}
                            className="bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold py-2 px-3 rounded-lg transition-colors flex items-center justify-center gap-1"
                          >
                            <X size={14} /> Decline
                          </button>
                        </>
                      )}

                      {userMode === "worker" && req.status === "Accepted" && (
                        <button
                          onClick={() => handleUpdateRequestStatus(req.id, "Completed")}
                          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2 px-3 rounded-lg transition-colors flex items-center justify-center gap-1"
                        >
                          <CheckCircle2 size={14} /> Mark as Completed
                        </button>
                      )}

                      {userMode === "customer" && req.status === "Pending" && (
                        <button
                          onClick={() => handleUpdateRequestStatus(req.id, "Cancelled")}
                          className="w-full bg-red-50 hover:bg-red-100 text-red-600 text-xs font-semibold py-2 px-3 rounded-lg transition-colors flex items-center justify-center gap-1"
                        >
                          <XCircle size={14} /> Cancel Request
                        </button>
                      )}

                      {req.status === "Completed" && (
                        <span className="text-xs text-emerald-600 font-medium flex items-center gap-1">
                          <CheckCircle2 size={14} /> Job completed successfully
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: MY SERVICES */}
        {activeTab === "services" && (
          <div className="space-y-6">
            {userMode === "customer" ? (
              <div className="bg-white rounded-2xl p-8 text-center border border-gray-200 max-w-xl mx-auto">
                <Briefcase className="mx-auto h-12 w-12 text-purple-500 mb-3" />
                <h3 className="text-lg font-bold text-gray-900">Switch to Worker Mode</h3>
                <p className="text-sm text-gray-500 mt-2 mb-6">
                  You are currently viewing as a Customer. Switch to Worker mode to create, edit, and offer services to other students.
                </p>
                <button
                  onClick={() => setUserMode("worker")}
                  className="bg-purple-600 hover:bg-purple-700 text-white px-5 py-2.5 rounded-xl font-semibold text-sm transition-colors inline-flex items-center gap-2"
                >
                  <Briefcase size={16} /> Enable Worker Mode
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-semibold text-gray-900">Offered Services</h2>
                    <p className="text-xs text-gray-500">
                      Manage services you provide on StudentHub platform.
                    </p>
                  </div>
                  <button
                    onClick={handleOpenCreateService}
                    className="bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 shadow-sm"
                  >
                    <Plus size={16} /> Create Service
                  </button>
                </div>

                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {services.map((service) => (
                    <div
                      key={service.id}
                      className={`bg-white rounded-2xl border ${
                        service.isActive ? "border-gray-200" : "border-gray-200 opacity-75 bg-gray-50"
                      } p-5 shadow-sm flex flex-col justify-between transition-all`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-100">
                            {service.category}
                          </span>

                          {/* Toggle Active Switch */}
                          <button
                            onClick={() => handleToggleServiceActive(service.id)}
                            className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full transition-colors ${
                              service.isActive
                                ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                : "bg-gray-200 text-gray-600 hover:bg-gray-300"
                            }`}
                            title="Click to toggle active state"
                          >
                            <Power size={12} />
                            {service.isActive ? "Active" : "Inactive"}
                          </button>
                        </div>

                        <h3 className="font-semibold text-gray-900 text-base mb-2">
                          {service.title}
                        </h3>

                        <p className="text-xs text-gray-500 line-clamp-3 mb-4">
                          {service.description}
                        </p>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-xs text-gray-500 py-3 border-t border-gray-100 mb-3">
                          <div className="flex items-center gap-1 text-amber-500 font-semibold">
                            <Star size={14} className="fill-amber-400" />
                            {service.rating.toFixed(1)} ({service.ordersCount} orders)
                          </div>

                          <div className="text-sm font-bold text-gray-900">
                            ${service.price}
                            <span className="text-xs text-gray-400 font-normal">
                              /{service.pricingType === "hourly" ? "hr" : "fixed"}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleOpenEditService(service)}
                            className="flex-1 border border-gray-200 hover:bg-gray-50 text-gray-700 text-xs font-semibold py-2 px-3 rounded-lg transition-colors flex items-center justify-center gap-1"
                          >
                            <Edit3 size={14} /> Edit
                          </button>
                          <button
                            onClick={() => handleDeleteService(service.id)}
                            className="border border-red-200 hover:bg-red-50 text-red-600 text-xs font-semibold p-2 rounded-lg transition-colors"
                            title="Delete service"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 3: APPLICATIONS */}
        {activeTab === "applications" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Job Applications</h2>
                <p className="text-xs text-gray-500">
                  Track proposals submitted to open campus listings.
                </p>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {applications.map((app) => (
                <div
                  key={app.id}
                  className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          app.status === "Accepted"
                            ? "bg-emerald-50 text-emerald-700"
                            : app.status === "Shortlisted"
                            ? "bg-purple-50 text-purple-700"
                            : app.status === "Rejected"
                            ? "bg-red-50 text-red-700"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {app.status}
                      </span>
                      <span className="text-xs text-gray-400">{app.appliedDate}</span>
                    </div>

                    <h3 className="font-semibold text-gray-900 text-base mb-1">
                      {app.jobTitle}
                    </h3>
                    <p className="text-xs text-gray-600 mb-3 font-mono bg-gray-50 p-2 rounded border border-gray-100">
                      "{app.coverNote}"
                    </p>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-3 border-t border-gray-100">
                    <span className="text-gray-500">Applicant: {app.applicantName}</span>
                    <span className="font-bold text-gray-900 text-sm">
                      Proposed: ${app.proposedRate}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: STATS */}
        {activeTab === "stats" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">Overview Stats</h2>
              <p className="text-xs text-gray-500">
                Key metrics and performance summary for your account.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Stat Card 1 */}
              <div className="bg-white rounded-2xl p-5 border border-gray-200 shadow-sm flex items-center gap-4">
                <div className="p-3 rounded-xl bg-purple-50 text-purple-600">
                  <DollarSign size={24} />
                </div>
                <div>
                  <p className="text-xs font-medium text-gray-500">
                    {userMode === "worker" ? "Total Earnings" : "Total Spent"}
                  </p>
                  <h3 className="text-xl font-bold text-gray-900 mt-0.5">
                    ${userMode === "worker" ? totalEarnings.toFixed(2) : totalSpent.toFixed(2)}
                  </h3>
                </div>
              </div>

              {/* Stat Card 2 */}
              <div className="bg-white rounded-2xl p-5 border border-gray-200 shadow-sm flex items-center gap-4">
                <div className="p-3 rounded-xl bg-blue-50 text-blue-600">
                  <Clock size={24} />
                </div>
                <div>
                  <p className="text-xs font-medium text-gray-500">Active Requests</p>
                  <h3 className="text-xl font-bold text-gray-900 mt-0.5">
                    {activeRequestsCount}
                  </h3>
                </div>
              </div>

              {/* Stat Card 3 */}
              <div className="bg-white rounded-2xl p-5 border border-gray-200 shadow-sm flex items-center gap-4">
                <div className="p-3 rounded-xl bg-emerald-50 text-emerald-600">
                  <CheckCircle2 size={24} />
                </div>
                <div>
                  <p className="text-xs font-medium text-gray-500">Completed Jobs</p>
                  <h3 className="text-xl font-bold text-gray-900 mt-0.5">
                    {completedJobsCount}
                  </h3>
                </div>
              </div>

              {/* Stat Card 4 */}
              <div className="bg-white rounded-2xl p-5 border border-gray-200 shadow-sm flex items-center gap-4">
                <div className="p-3 rounded-xl bg-amber-50 text-amber-600">
                  <Award size={24} />
                </div>
                <div>
                  <p className="text-xs font-medium text-gray-500">
                    {userMode === "worker" ? "Active Services" : "Rating Given"}
                  </p>
                  <h3 className="text-xl font-bold text-gray-900 mt-0.5">
                    {userMode === "worker" ? activeServicesCount : "4.9 / 5.0"}
                  </h3>
                </div>
              </div>
            </div>

            {/* Additional Performance Card */}
            <div className="bg-white rounded-2xl p-6 border border-gray-200 shadow-sm mt-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                  <TrendingUp size={18} className="text-purple-600" />
                  Monthly Performance & Activity
                </h3>
                <span className="text-xs bg-emerald-50 text-emerald-700 px-2.5 py-1 rounded-full font-medium">
                  +12.4% vs last month
                </span>
              </div>
              <div className="h-32 bg-purple-50/50 rounded-xl border border-purple-100 flex items-center justify-center text-sm text-purple-700 font-medium">
                Activity & Revenue Metrics Visualizer
              </div>
            </div>
          </div>
        )}
      </main>

      {/* CREATE / EDIT SERVICE MODAL */}
      {isServiceModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-gray-100">
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
              <h3 className="text-lg font-bold text-gray-900">
                {editingServiceId ? "Edit Service" : "Create New Service"}
              </h3>
              <button
                onClick={() => setIsServiceModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveService} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Service Title
                </label>
                <input
                  type="text"
                  required
                  value={serviceFormData.title}
                  onChange={(e) =>
                    setServiceFormData({ ...serviceFormData, title: e.target.value })
                  }
                  placeholder="e.g. Organic Chemistry Peer Tutoring"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Category
                  </label>
                  <select
                    value={serviceFormData.category}
                    onChange={(e) =>
                      setServiceFormData({ ...serviceFormData, category: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:outline-none"
                  >
                    <option value="Programming">Programming</option>
                    <option value="Academics">Academics</option>
                    <option value="Design">Design</option>
                    <option value="Writing">Writing</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Pricing Type
                  </label>
                  <select
                    value={serviceFormData.pricingType}
                    onChange={(e) =>
                      setServiceFormData({
                        ...serviceFormData,
                        pricingType: e.target.value as "hourly" | "fixed",
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:outline-none"
                  >
                    <option value="hourly">Hourly Rate ($/hr)</option>
                    <option value="fixed">Fixed Price ($)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Price ($)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={serviceFormData.price}
                  onChange={(e) =>
                    setServiceFormData({
                      ...serviceFormData,
                      price: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={3}
                  required
                  value={serviceFormData.description}
                  onChange={(e) =>
                    setServiceFormData({ ...serviceFormData, description: e.target.value })
                  }
                  placeholder="Describe your service in detail..."
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsServiceModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-gray-600 hover:text-gray-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold rounded-xl shadow-sm transition-colors"
                >
                  {editingServiceId ? "Save Changes" : "Create Service"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
