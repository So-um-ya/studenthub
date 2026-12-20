import React from 'react';

const Navbar = () => (
  <nav className="p-4 bg-white shadow-sm flex justify-between items-center">
    <h1 className="text-xl font-bold text-blue-600">StudentHub</h1>
    <div className="space-x-4">
      <a href="/" className="text-gray-600">Explore</a>
      <button className="bg-blue-600 text-white px-4 py-2 rounded-lg">Login</button>
    </div>
  </nav>
);

export default Navbar;
