/* MMMUT B.Tech CSE, 1st year, Semester II syllabus (typed from the university syllabus pages). */
const SYLLABUS = [
  { code: "BSM-160", name: "Engineering Mathematics II", units: [
    "Ordinary Differential Equations I: linear ODEs with constant coefficients (nth order), complementary function and particular integral, simultaneous linear ODEs, second order ODEs by changing dependent and independent variables, variation of parameters, engineering applications",
    "Ordinary Differential Equations II: series solution of second order ODEs with variable coefficients (Frobenius method), Bessel and Legendre equations and series solutions, properties of Bessel functions and Legendre polynomials",
    "Partial Differential Equations: first order PDEs, Lagrange's solution, Charpit's method, second order PDEs with constant and reducible to constant coefficients, classification of linear second order PDEs",
    "Laplace Transform: transforms of derivatives and integrals, unit step function, periodic functions, inverse transform, convolution theorem, solving linear and simultaneous ODEs and PDEs"], labs: [] },
  { code: "BSM-190", name: "Environmental Science and Green Chemistry", units: [
    "Basic chemical concepts: periodic properties, ionization potential, electron affinity, electronegativity, mole concept, molarity, normality, chemical bonding, MO theory and diagrams of diatomic molecules, hydrogen bonding, electrophiles, nucleophiles, inductive and mesomeric effects, reaction mechanism, acidity, basicity, pH",
    "Atmospheric and water chemistry: atmosphere layers, temperature inversion, air pollution, global warming, greenhouse effect, acid rain, ozone depletion, smog, water sources and impurities, WHO and BIS guidelines, hardness, zeolite, lime soda, ion exchange, reverse osmosis",
    "Spectroscopic methods: absorbance, transmittance, Beer-Lambert law, UV-Visible, fluorescence, IR and NMR spectroscopy, monitoring pollution, non-biodegradable polymers, incineration, biodegradable polymers",
    "Green chemistry: green technology, new trends, microwave heating, ultrasound, green synthesis pathways, green reagents and solvents"], labs: [
    "Determination of temporary and permanent hardness of water using EDTA", "Determination of alkalinity of a water sample", "Determination of chloride content in water by Mohr's method", "Percentage of available chlorine in bleaching powder", "Iron content using K3[Fe(CN)6] as external indicator", "Electrical conductivity / TDS of water using conductivity meter", "Dissolved carbon dioxide in water", "Biochemical oxygen demand of sewage influent", "Lambda max of a compound using UV-Visible spectrophotometer", "Nickel / cobalt / copper solutions by UV-visible spectrometry", "Examples of green synthesis reactions", "Turbidity of water", "Iodoform test", "Synthesis of Bakelite or polyacrylic acid"] },
  { code: "BEE-160", name: "Basic Electrical Engineering", units: [
    "DC circuit analysis and network theorems: network concepts, active and passive elements, sources, source transformation, Kirchhoff's laws, loop and nodal analysis, star-delta, superposition, Thevenin, Norton, maximum power transfer",
    "AC circuits: AC fundamentals, series, parallel and series-parallel RLC circuits, resonance, three phase systems, star and delta, line and phase relations, three phase power and measurement",
    "Measuring instruments: measurement, units, dimensions, standards, errors and analysis, PMMC, moving iron and electrodynamometer instruments, shunts and multipliers",
    "Magnetic circuits and transformers: magnetic circuits, B-H curve, hysteresis, eddy current losses, single phase transformer principle, construction, EMF equation, losses, efficiency, OC and SC tests, auto transformer"], labs: [
    "Verification of Kirchhoff's laws", "Verification of Norton's theorem", "Verification of Thevenin's theorem", "Verification of superposition theorem", "Verification of maximum power transfer theorem", "Verification of series R-L-C circuit", "Verification of parallel R-L-C circuit", "Power and power factor of three phase inductive load by two wattmeter method", "OC and SC test of a single phase transformer"] },
  { code: "BCS-161", name: "Web Designing-2", units: [
    "Introduction to Node.js, development environment, Node.js modules, Node Package Manager",
    "Creating a web server, file system, debugging Node.js, events, Express.js, serving static resources",
    "Basics of MySQL, query building, database connectivity using Node.js",
    "Introduction to Nginx, AWS EC2, hosting web applications on AWS"], labs: [
    "Create an authentication API using Node.js", "Create a session management API in Node.js", "Web application to search an employee in a database", "Web application to generate an employee salary receipt", "Web application for employee leave management", "Host the employee web application on AWS EC2"] },
  { code: "BHS-152", name: "Technical Writing and Professional Communication", units: [
    "Language vs communication, signs and symbols, types of communication, LSRW skills, phrase, clause and sentence in professional drafting, clarity, conciseness, bias-free writing, pre-writing, drafting, re-writing",
    "Technical paper writing, research paper methods, thesis writing, professional presentations and seminar delivery",
    "Professional drafting: letters and e-mails, job applications, cover letters, DO letters, CV and resume, report writing, technical proposals",
    "Professional meetings, action taken report, notice, circular, agenda, minutes, Gen-Z, cyber identity, netiquette, social media, video conferencing, telephone etiquette"], labs: [
    "Vowel and consonant sounds", "Monophthongs and diphthongs", "Syllable, word stress and intonation", "Non-verbal communication in cross-cultural environments", "Developing and proofreading a speech", "Argumentative skills and group dynamics", "Preparing CV, biodata and resume", "Types of interview and interview skills", "GD, PI and telephonic interview", "Presentation, extempore, debate and video conferencing", "Netiquette while writing blogs on social media", "Ethical usage of generative AI"] },
  { code: "BCS-162", name: "Design Thinking in Information and Understanding", units: [
    "Introduction to design thinking: design elements and principles, framework (empathise, define, ideate, prototype, test), tools such as persona, journey map, brainstorming",
    "Innovation and product design: innovation vs creativity, teams, measuring value, problem formation, product strategy, value, planning, specifications",
    "Design thinking for strategic innovation, implementation in industries, software development and startups",
    "Design thinking in various sectors: case studies, prototyping, usability testing, interpreting results, computational thinking, careers"], labs: [
    "Study the design thinking process and stages", "Collect and analyse user data and define requirements", "Define a problem statement using How Might We and root cause analysis", "Brainstorm ideas and select a feasible solution", "Evaluate innovation value and impact", "Product or service strategy and value proposition", "Create a low-fidelity or digital prototype", "Usability testing and feedback analysis", "Business model and implementation plan", "Complete design thinking cycle for a sector problem"] }
];
