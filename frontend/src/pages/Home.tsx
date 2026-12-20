import React, { useState } from 'react';
import SearchBar from '../components/SearchBar';
import Navbar from '../components/Navbar';
import { WorkerCard } from '../components/WorkerCard';

// Dummy data for now - in a real app, this would come from an API
const featuredWorkers = [
  {
    id: "w1",
    user: { name: "Alex Johnson", avatarUrl: null, isVerified: true, college: { name: "Tech University", city: "NYC" } },
    stats: { avgRating: 4.8, reviewCount: 50, completedJobs: 120 },
    skills: [{ name: "Python", level: "ADVANCED", slug: "python" }, { name: "Django", level: "ADVANCED", slug: "django" }],
    topService: { title: "Python Tutoring", price: { amount: 500, currency: "INR", type: "hourly" } },
    isOpenToWork: true,
  },
  {
    id: "w2",
    user: { name: "Sarah Smith", avatarUrl: null, isVerified: false, college: { name: "Design Institute", city: "LA" } },
    stats: { avgRating: 4.9, reviewCount: 30, completedJobs: 80 },
    skills: [{ name: "Video Editing", level: "EXPERT", slug: "video-editing" }, { name: "Premiere Pro", level: "EXPERT", slug: "premiere" }],
    topService: { title: "Professional Video Editing", price: { amount: 1500, currency: "INR", type: "project" } },
    isOpenToWork: true,
  }
];

const Home = () => {
  const [results, setResults] = useState(null);

  const suggestions = ["Python tutor", "Video editor", "Java help"];

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />

      {/* Hero Section */}
      <section className="bg-white py-20 px-8 text-center border-b border-gray-100">
        <h1 className="text-5xl font-extrabold text-gray-900 mb-6">Find someone who can get it done.</h1>
        <p className="text-lg text-gray-600 mb-8 max-w-2xl mx-auto">Connect with skilled students on campus for your projects, tutoring, and more.</p>
        <SearchBar onResults={setResults} />

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <span className="text-gray-500">Popular:</span>
          {suggestions.map(s => (
            <button key={s} className="px-4 py-1.5 bg-gray-100 rounded-full text-sm font-medium text-gray-700 hover:bg-gray-200 transition">
              {s}
            </button>
          ))}
        </div>
      </section>

      {/* Featured Workers */}
      <section className="py-16 px-8 max-w-6xl mx-auto">
        <h2 className="text-3xl font-bold mb-8 text-gray-900">Featured Workers</h2>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {featuredWorkers.map(worker => (
            <WorkerCard key={worker.id} worker={worker} />
          ))}
        </div>
      </section>

      {/* Categories Grid (Mock) */}
      <section className="py-16 px-8 bg-gray-100">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-3xl font-bold mb-8 text-gray-900">Browse Categories</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {["Tutoring", "Design", "Development", "Writing", "Marketing", "Video", "Consulting", "Other"].map(cat => (
              <div key={cat} className="p-6 bg-white rounded-xl shadow-sm text-center hover:shadow-md transition">
                <h3 className="font-semibold text-lg">{cat}</h3>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA for Workers */}
      <section className="py-20 px-8 text-center bg-indigo-600 text-white">
        <h2 className="text-3xl font-bold mb-4">Are you a student worker?</h2>
        <p className="text-lg mb-8 opacity-90">Join our marketplace and start finding jobs today.</p>
        <button className="px-8 py-3 bg-white text-indigo-600 rounded-lg font-semibold hover:bg-gray-100 transition">
          Create a Worker Profile
        </button>
      </section>
    </div>
  );
};

export default Home;
