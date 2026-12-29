import type { FormEvent } from 'react';
import { calculateNights } from '../utils/dateUtils';

interface SearchFormProps {
  city: string;
  checkIn: string;
  checkOut: string;
  isLoading: boolean;
  setCity: (value: string) => void;
  setCheckIn: (value: string) => void;
  setCheckOut: (value: string) => void;
  handleSubmit: (event: FormEvent<HTMLFormElement>) => void;
  handleCancel: () => void;
}

export function SearchForm({ city, checkIn, checkOut, isLoading, setCity, setCheckIn, setCheckOut, handleSubmit, handleCancel }: SearchFormProps) {
  const nights = calculateNights(checkIn, checkOut);
  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <div className="field">
        <label htmlFor="city">City</label>
        <input
          id="city"
          name="city"
          type="text"
          placeholder="e.g. Paris, Tokyo, London"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          disabled={isLoading}
          required
        />
      </div>

      <div className="date-row">
        <div className="field">
          <label htmlFor="checkIn">Check-in Date</label>
          <input
            id="checkIn"
            name="checkIn"
            type="date"
            value={checkIn}
            onChange={(e) => setCheckIn(e.target.value)}
            disabled={isLoading}
            required
          />
        </div>

        <div className="field">
          <label htmlFor="checkOut">Check-out Date</label>
          <input
            id="checkOut"
            name="checkOut"
            type="date"
            value={checkOut}
            onChange={(e) => setCheckOut(e.target.value)}
            disabled={isLoading}
            required
          />
        </div>
      </div>

      {nights !== null && (
        <p className="nights-hint">
          {nights} {nights === 1 ? 'night' : 'nights'} stay
        </p>
      )}

      <div className="actions">
        <button type="submit" className="btn-primary" disabled={isLoading}>
          {isLoading ? 'Searching...' : 'Find Best Rate'}
        </button>
        {isLoading && (
          <button type="button" className="btn-secondary" onClick={handleCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
