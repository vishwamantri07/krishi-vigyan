
export interface Farmer {
  id: number;
  name: string;
  village: string;
  crop: string;
  quantity: number;
  corridor: string;
  destination: string;
  readyDay: number;
}

export const farmers: Farmer[] = [
  {
    id: 1,
    name: "Ramesh",
    village: "Hubballi",
    crop: "Tomato",
    quantity: 8,
    corridor: "NH48",
    destination: "Bengaluru",
    readyDay: 0,
  },
  {
    id: 2,
    name: "Mahesh",
    village: "Haveri",
    crop: "Tomato",
    quantity: 8,
    corridor: "NH48",
    destination: "Bengaluru",
    readyDay: 0,
  },
  {
    id: 3,
    name: "Suresh",
    village: "Ranebennur",
    crop: "Tomato",
    quantity: 6,
    corridor: "NH48",
    destination: "Bengaluru",
    readyDay: 2,
  },
  {
    id: 4,
    name: "Manjunath",
    village: "Haveri",
    crop: "Onion",
    quantity: 10,
    corridor: "NH48",
    destination: "Bengaluru",
    readyDay: 0,
  },
  {
    id: 5,
    name: "Prakash",
    village: "Belagavi",
    crop: "Onion",
    quantity: 6,
    corridor: "NH48",
    destination: "Bengaluru",
    readyDay: 0,
  },
  {
    id: 6,
    name: "Kumar",
    village: "Hubballi",
    crop: "Potato",
    quantity: 8,
    corridor: "NH48",
    destination: "Bengaluru",
    readyDay: 0,
  },
  {
    id: 7,
    name: "Shivappa",
    village: "Haveri",
    crop: "Potato",
    quantity: 8,
    corridor: "NH48",
    destination: "Bengaluru",
    readyDay: 0,
  },
];
