import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Calendar, Star, CheckCircle, Clock, Award, Briefcase } from 'lucide-react';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/useAuth';
import api from '../lib/api';

const Profile = () => {
  const { user: authUser } = useAuth();

  const { data: liveProfile } = useQuery({
    queryKey: ['my-profile', authUser?.id],
    queryFn: async () => {
      const res = await api.get('/users/me');
      return res.data?.data ?? null;
    },
    enabled: !!authUser,
    retry: false,
  });

  // Fallback demo profile when signed out or before profile data loads
  const user = {
    name: liveProfile?.user?.name || authUser?.name || 'Alice Johnson',
    college: liveProfile?.user?.college?.name || 'University of Engineering',
    year: liveProfile?.year || 'Junior',
    avatar:
      liveProfile?.user?.avatarUrl ||
      `https://ui-avatars.com/api/?name=${encodeURIComponent(
        liveProfile?.user?.name || authUser?.name || 'Alice Johnson'
      )}&background=random`,
    bio:
      liveProfile?.bio ||
      'Passionate developer and student leader. Looking to help peers with technical projects and tutoring.',
    skills:
      Array.isArray(liveProfile?.skills) && liveProfile.skills.length > 0
        ? liveProfile.skills.map((s: string | { name: string }) =>
            typeof s === 'string' ? s : s.name
          )
        : ['React', 'Node.js', 'Python', 'Tailwind CSS', 'UI/UX Design'],
    rating: liveProfile?.stats?.avgRating ?? 4.8,
    completedJobs: liveProfile?.stats?.completedJobs ?? 24,
    responseRate: '95%',
    availability: 'Mon - Fri: 4pm - 8pm, Sat: 10am - 2pm',
    services: [
      { id: 1, title: 'Web Development Tutoring', price: '$20/hr' },
      { id: 2, title: 'Code Review', price: '$15/hr' },
    ],
    reviews: [
      { id: 1, reviewer: 'Bob', comment: 'Excellent work, very professional!', rating: 5 },
      { id: 2, reviewer: 'Charlie', comment: 'Helpful and quick response.', rating: 4.5 },
    ],
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <div className="p-8">
        <div className="max-w-4xl mx-auto bg-white rounded-lg shadow p-6">
        {/* Profile Header */}
        <div className="flex items-center gap-6 mb-6">
          <img src={user.avatar} alt={user.name} className="w-24 h-24 rounded-full" />
          <div>
            <h1 className="text-3xl font-bold flex items-center gap-2">
              {user.name}
              <CheckCircle className="text-blue-500 w-6 h-6" />
            </h1>
            <p className="text-gray-600">{user.college} • {user.year}</p>
          </div>
        </div>

        {/* Bio */}
        <p className="text-gray-700 mb-6">{user.bio}</p>

        {/* Skills */}
        <div className="mb-6">
          <h2 className="text-xl font-semibold mb-2">Skills</h2>
          <div className="flex flex-wrap gap-2">
            {user.skills.map(skill => (
              <span key={skill} className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-sm font-medium">
                {skill}
              </span>
            ))}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="text-center p-3 bg-gray-100 rounded-lg">
            <Star className="mx-auto text-yellow-500 mb-1" />
            <p className="font-bold">{user.rating}</p>
            <p className="text-sm text-gray-600">Rating</p>
          </div>
          <div className="text-center p-3 bg-gray-100 rounded-lg">
            <Briefcase className="mx-auto text-blue-500 mb-1" />
            <p className="font-bold">{user.completedJobs}</p>
            <p className="text-sm text-gray-600">Jobs</p>
          </div>
          <div className="text-center p-3 bg-gray-100 rounded-lg">
            <Clock className="mx-auto text-green-500 mb-1" />
            <p className="font-bold">{user.responseRate}</p>
            <p className="text-sm text-gray-600">Resp. Rate</p>
          </div>
        </div>

        {/* Schedule & Services */}
        <div className="grid grid-cols-2 gap-6 mb-6">
          <div>
            <h2 className="text-xl font-semibold mb-2 flex items-center gap-2">
              <Calendar className="w-5 h-5" /> Availability
            </h2>
            <p className="text-gray-700">{user.availability}</p>
          </div>
          <div>
            <h2 className="text-xl font-semibold mb-2 flex items-center gap-2">
              <Award className="w-5 h-5" /> Services
            </h2>
            {user.services.map(s => (
              <div key={s.id} className="flex justify-between text-sm py-1 border-b">
                <span>{s.title}</span>
                <span className="font-bold">{s.price}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Reviews */}
        <div className="mb-8">
          <h2 className="text-xl font-semibold mb-4">Reviews</h2>
          {user.reviews.map(r => (
            <div key={r.id} className="mb-3 p-3 bg-gray-50 rounded">
              <p className="font-semibold text-sm">{r.reviewer} - {r.rating} stars</p>
              <p className="text-gray-700">{r.comment}</p>
            </div>
          ))}
        </div>

        {/* CTA */}
        <button className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-lg transition-colors">
          Request Service
        </button>
        </div>
      </div>
    </div>
  );
};

export default Profile;
